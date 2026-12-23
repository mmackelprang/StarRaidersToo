"""Tests for scn2glb.py: python -m unittest discover -s tools

They build their own small SceneKit archives, so they do not need the files of the iOS game.
"""

import contextlib
import io
import json
import math
import plistlib
import struct
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np
from PIL import Image, PngImagePlugin

import scn2glb

# A square in the plane z = 0 that faces +z
SQUARE = [(0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0)]
TRIANGLES, POLYGONS = 0, 4


def floats(values):
    return np.asarray(values, "<f4").tobytes()


class Scene:
    """Writes the few parts of an NSKeyedArchiver file that SceneKit scenes consist of"""

    def __init__(self):
        self.objects = ["$null"]
        self.nodes = []
        self.up = 0, 1, 0

    def add(self, value, class_name=None):
        if class_name:
            value = {**value, "$class": self.add({"$classname": class_name})}
        self.objects.append(value)
        return plistlib.UID(len(self.objects) - 1)

    def array(self, items):
        return self.add({"NS.objects": items}, "NSMutableArray")

    def material(self, name="hull", numbered=False, **images):
        def image(path):
            key, value = self.add("path"), self.add(path)
            if numbered:
                return self.add({"NS.key.0": key, "NS.object.0": value}, "NSDictionary")
            return self.add({"NS.keys": [key], "NS.objects": [value]}, "NSDictionary")
        channels = {channel: self.add({"image": image(path)}, "SCNMaterialProperty") for channel, path in images.items()}
        return self.add({"name": self.add(name), **channels}, "SCNMaterial")

    def source(self, values, kind="<f4"):
        values = np.asarray(values, kind)
        return self.add({
            "data": self.add({"NS.data": values.tobytes()}, "NSData"), "vectorCount": len(values),
            "componentsPerVector": values.shape[1], "bytesPerComponent": values.itemsize,
            "floatComponents": values.dtype.kind == "f", "dataStride": values.itemsize * values.shape[1], "dataOffset": 0,
        }, "SCNGeometrySource")

    def element(self, indices, count, primitive=TRIANGLES):
        return self.add({"elementData": np.asarray(indices, "<u2").tobytes(), "primitiveType": primitive,
                         "primitiveCount": count, "bytesPerIndex": 2}, "SCNGeometryElement")

    def geometry(self, materials, elements=None, points=SQUARE, normals=None, uvs=None):
        semantic = "kGeometrySourceSemantic"
        return self.add({
            semantic + "Vertex": self.array([self.source(points)]),
            semantic + "Normal": self.array([self.source(normals or [(0, 0, 1)] * len(points))]),
            semantic + "Texcoord": self.array([self.source(uvs or [p[:2] for p in points])]),
            "elements": self.array(elements or [self.element([0, 1, 2, 0, 2, 3], 2)]),
            "materials": self.array(materials),
        }, "SCNGeometry")

    def node(self, geometry=None, children=(), top=True, position=(0, 0, 0), rotation=(0, 0, 0, 0), scale=(1, 1, 1), **more):
        node = self.add({
            "position": floats(position), "rotation": floats(rotation), "scale": floats(scale), "hidden": False,
            "childNodes": self.array(list(children)), **({"geometry": geometry} if geometry else {}), **more,
        }, "SCNNode")
        if top:
            self.nodes.append(node)
        return node

    def save(self, path):
        self.add({"rootNode": self.node(children=self.nodes, top=False), "upAxis": floats(self.up)}, "SCNScene")
        path.write_bytes(plistlib.dumps({"$objects": self.objects}, fmt=plistlib.FMT_BINARY))


class Glb:
    """Reads a .glb back as a renderer would"""

    def __init__(self, data):
        magic, version, length = struct.unpack_from("<III", data)
        assert (magic, version, length) == (0x46546C67, 2, len(data))
        size, = struct.unpack_from("<I", data, 12)
        self.json = json.loads(data[20:20 + size])
        self.binary = data[28 + size:]
        self.materials = self.json["materials"]

    def view(self, index):
        view = self.json["bufferViews"][index]
        return self.binary[view["byteOffset"]:view["byteOffset"] + view["byteLength"]]

    def accessor(self, index):
        a = self.json["accessors"][index]
        kind = {5123: "<u2", 5125: "<u4", 5126: "<f4"}[a["componentType"]]
        return np.frombuffer(self.view(a["bufferView"]), kind).reshape(a["count"], {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[a["type"]])

    @property
    def primitives(self):
        return [p for mesh in self.json["meshes"] for p in mesh["primitives"]]

    def corners(self, primitive, attribute="POSITION"):
        """[triangle, corner, component]"""
        indices = self.accessor(primitive["indices"])[:, 0].astype(int)
        return self.accessor(primitive["attributes"][attribute])[indices].reshape(len(indices) // 3, 3, -1)

    def image(self, reference):
        texture = self.json["textures"][reference["index"]]
        source = texture["extensions"]["EXT_texture_webp"]["source"]
        self.bytes = self.view(self.json["images"][source]["bufferView"])
        return Image.open(io.BytesIO(self.bytes))


class Scn2Glb(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.scene = Scene()

    def picture(self, name, colour, size=8, **save):
        """`colour`: a tuple, or a number for a grey picture"""
        path = self.folder / name
        path.parent.mkdir(exist_ok=True)
        Image.new("RGB" if isinstance(colour, tuple) else "L", (size, size), colour).save(path, **save)
        return name

    def hull(self, **more):
        return self.scene.material(diffuse=self.picture("hull.png", (200, 100, 50)), **more)

    def run_tool(self, *options):
        source, target = self.folder / "ship.scn", self.folder / "ship.glb"
        self.scene.save(source)
        self.output = io.StringIO()
        with mock.patch.object(sys, "argv", ["scn2glb.py", *options, str(source), str(target)]), \
                contextlib.redirect_stdout(self.output), contextlib.redirect_stderr(self.output):
            try:
                code = scn2glb.main()
            except SystemExit as end:
                code = end.code
        self.assertFalse(code, self.output.getvalue())
        return Glb(target.read_bytes())

    def assert_colour(self, image, expected):
        colour = np.asarray(image.convert("RGB")).reshape(-1, 3).mean(0)
        self.assertLess(np.abs(colour - expected).max(), 6, f"{colour}, not {expected}")

    # --- Textures and materials ---

    def test_finds_textures_in_both_kinds_of_dictionaries(self):
        for i, numbered in enumerate((False, True)):
            colour = (200, 100 * i, 50)
            self.scene.node(self.scene.geometry([self.scene.material(numbered=numbered, diffuse=self.picture(f"{i}.png", colour))]))
        glb = self.run_tool()
        self.assertEqual(len(glb.materials), 2)
        for i, material in enumerate(glb.materials):
            self.assert_colour(glb.image(material["pbrMetallicRoughness"]["baseColorTexture"]), (200, 100 * i, 50))

    def test_packs_the_metal_roughness_and_occlusion_that_lie_beside_the_colour(self):
        for part, value in (("AO", 210), ("Roughness", 120), ("Metallic", 30)):
            self.picture(f"skin/Ship_{part}.png", value)
        colour = self.picture("skin/Ship_BaseColor.png", (90, 80, 70))
        glow = self.picture("skin/Ship_Emissive.png", (0, 200, 0))
        self.scene.node(self.scene.geometry([self.scene.material(diffuse=colour, emission=glow)]))
        glb = self.run_tool()
        material, = glb.materials
        pbr = material["pbrMetallicRoughness"]
        self.assertEqual((pbr["metallicFactor"], pbr["roughnessFactor"]), (1, 1))
        self.assert_colour(glb.image(pbr["metallicRoughnessTexture"]), (210, 120, 30))
        self.assertEqual(material["occlusionTexture"]["index"], pbr["metallicRoughnessTexture"]["index"])
        self.assert_colour(glb.image(material["emissiveTexture"]), (0, 200, 0))
        self.assertEqual(material["emissiveFactor"], [1, 1, 1])

    def test_knows_the_short_name_of_metal_and_does_not_invent_occlusion(self):
        self.picture("MS5_Metal.png", 30)
        self.picture("MS5_Roughness.png", 120)
        rough = self.picture("MS5_Roughness.jpg", 120)  # The station has its roughness as its occlusion, by mistake
        self.scene.node(self.scene.geometry([self.scene.material(
            diffuse=self.picture("MS5_Diffuse2.png", (90, 80, 70)), ambientOcclusion=rough)]))
        glb = self.run_tool()
        material, = glb.materials
        self.assert_colour(glb.image(material["pbrMetallicRoughness"]["metallicRoughnessTexture"]), (255, 120, 30))
        self.assertNotIn("occlusionTexture", material)

    def test_a_material_without_such_maps_is_not_almost_all_metal(self):
        self.scene.node(self.scene.geometry([self.hull()]))
        pbr = self.run_tool().materials[0]["pbrMetallicRoughness"]
        self.assertLess(pbr["metallicFactor"], 0.5)
        self.assertNotIn("metallicRoughnessTexture", pbr)

    def test_reads_maps_with_16_bits(self):
        self.picture("Ship_Metallic.png", 0)
        Image.fromarray(np.full((8, 8), 120 * 257, np.uint16)).save(self.folder / "Ship_Roughness.png")
        self.scene.node(self.scene.geometry([self.scene.material(diffuse=self.picture("Ship_BaseColor.png", (90, 80, 70)))]))
        glb = self.run_tool()
        self.assert_colour(glb.image(glb.materials[0]["pbrMetallicRoughness"]["metallicRoughnessTexture"]), (255, 120, 0))

    def test_takes_the_png_original_of_a_jpg(self):
        self.picture("hull.jpg", (0, 0, 250))
        self.picture("hull.png", (200, 100, 50))
        self.scene.node(self.scene.geometry([self.scene.material(diffuse="hull.jpg")]))
        glb = self.run_tool()
        self.assert_colour(glb.image(glb.materials[0]["pbrMetallicRoughness"]["baseColorTexture"]), (200, 100, 50))

    def test_textures_are_webp_and_no_larger_than_asked(self):
        self.scene.node(self.scene.geometry([self.scene.material(diffuse=self.picture("hull.png", (1, 2, 3), size=64))]))
        for options, size in ((["--max-texture", "16"], 16), ([], 64)):
            glb = self.run_tool(*options)
            image = glb.image(glb.materials[0]["pbrMetallicRoughness"]["baseColorTexture"])
            self.assertEqual((image.format, image.size), ("WEBP", (size, size)))
            self.assertEqual(glb.json["images"][0]["mimeType"], "image/webp")
            self.assertEqual(glb.json["extensionsRequired"], ["EXT_texture_webp"])

    def normal_map(self, points_down):
        """Of a field of round bumps: green is up in glTF, and down in many other programs"""
        y, x = np.mgrid[0:128, 0:128] * (2 * np.pi / 32)
        slope_right, slope_down = np.cos(x) * np.sin(y), np.sin(x) * np.cos(y)
        normal = np.stack([-slope_right, -slope_down if points_down else slope_down, np.ones_like(x)], -1)
        normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
        Image.fromarray(((normal + 1) * 127.5).round().astype(np.uint8)).save(self.folder / "normal.png")
        return np.dstack([normal[..., 0], -normal[..., 1] if points_down else normal[..., 1], normal[..., 2]])

    def test_normal_maps_have_green_up_whatever_the_original_has(self):
        self.scene.node(self.scene.geometry([self.hull(normal="normal.png")]))
        for points_down in (False, True):
            expected = self.normal_map(points_down)
            glb = self.run_tool()
            seen = np.asarray(glb.image(glb.materials[0]["normalTexture"]).convert("RGB")) / 127.5 - 1
            self.assertLess(np.abs(seen - expected).mean(), 0.05, f"points_down: {points_down}")

    def test_a_missing_texture_is_an_error(self):
        self.scene.node(self.scene.geometry([self.scene.material(diffuse="lost.png")]))
        with self.assertRaisesRegex(FileNotFoundError, "lost.png"):
            self.run_tool()

    # --- Meshes ---

    def test_reads_polygons_with_their_counts_first(self):
        self.scene.node(self.scene.geometry([self.hull()], [self.scene.element([4, 3, 0, 1, 2, 3, 0, 1, 2], 2, POLYGONS)]))
        glb = self.run_tool()
        triangles = glb.corners(glb.primitives[0])
        expected = [[SQUARE[i] for i in t] for t in ((0, 1, 2), (0, 2, 3), (0, 1, 2))]
        np.testing.assert_allclose(triangles, expected)

    def test_keeps_every_visible_mesh_that_has_a_material(self):
        hull = self.hull()
        for i in range(3):
            self.scene.node(self.scene.geometry([hull]), position=(10 * i, 0, 0))
        self.scene.node(self.scene.geometry([]), position=(100, 0, 0))
        self.scene.node(self.scene.geometry([hull]), position=(200, 0, 0), hidden=True)
        self.scene.node(children=[self.scene.node(self.scene.geometry([hull]), top=False)], position=(300, 0, 0), hidden=True)
        glb = self.run_tool()
        self.assertEqual([glb.corners(p).min(axis=(0, 1))[0] for p in glb.primitives], [0, 10, 20])
        self.assertEqual(len(glb.materials), 1)

    def test_element_i_has_material_i(self):
        materials = [self.scene.material(name, diffuse=self.picture(f"{name}.png", colour))
                     for name, colour in (("red", (250, 0, 0)), ("blue", (0, 0, 250)))]
        elements = [self.scene.element([0, 1, 2], 1), self.scene.element([0, 2, 3], 1)]
        self.scene.node(self.scene.geometry(materials, elements))
        glb = self.run_tool()
        self.assertEqual(len(glb.primitives), 2)
        for primitive, corner, colour in zip(glb.primitives, (SQUARE[1], SQUARE[3]), ((250, 0, 0), (0, 0, 250))):
            self.assertIn(corner, [tuple(c) for c in glb.corners(primitive)[0]])
            pbr = glb.materials[primitive["material"]]["pbrMetallicRoughness"]
            self.assert_colour(glb.image(pbr["baseColorTexture"]), colour)

    def test_bakes_the_transforms_of_all_parents(self):
        child = self.scene.node(self.scene.geometry([self.hull()]), top=False, position=(1, 0, 0), scale=(2, 2, 2))
        self.scene.node(children=[child], position=(0, 0, 5), rotation=(0, 1, 0, math.pi / 2))
        glb = self.run_tool()
        primitive, = glb.primitives
        # (x, y, z) becomes (2x + 1, 2y, 2z), then (z, y, -x), then (x, y, z + 5)
        expected = [[(0, 2 * SQUARE[i][1], 4 - 2 * SQUARE[i][0]) for i in t] for t in ((0, 1, 2), (0, 2, 3))]
        np.testing.assert_allclose(glb.corners(primitive), expected, atol=1e-5)
        np.testing.assert_allclose(glb.corners(primitive, "NORMAL"), np.full((2, 3, 3), (1, 0, 0)), atol=1e-5)
        self.assertEqual(glb.json["nodes"], [{"mesh": 0}])

    def test_stands_a_scene_upright_whose_up_is_z(self):
        self.scene.up = 0, 0, 1
        self.scene.node(self.scene.geometry([self.hull()], points=[(x, y, 3) for x, y, _ in SQUARE]))
        glb = self.run_tool()
        primitive, = glb.primitives
        self.assertEqual({tuple(p) for p in glb.accessor(primitive["attributes"]["POSITION"]).tolist()},
                         {(0, 3, 0), (1, 3, 0), (1, 3, -1), (0, 3, -1)})
        np.testing.assert_allclose(glb.corners(primitive, "NORMAL"), np.full((2, 3, 3), (0, 1, 0)), atol=1e-5)

    def test_a_mirrored_mesh_still_faces_outwards(self):
        self.scene.node(self.scene.geometry([self.hull()]), scale=(1, 1, -1))
        glb = self.run_tool()
        for a, b, c in glb.corners(glb.primitives[0]):
            np.testing.assert_allclose(np.cross(b - a, c - a), (0, 0, -1))

    def test_bakes_the_rest_pose_of_a_skin(self):
        """weight * bone world * inverse bind * base bind, and the place of the mesh itself does not matter"""
        def matrix(x=0, y=0, z=0):
            m = np.eye(4)
            m[:3, 3] = x, y, z
            return floats(m.T)
        bones = [self.scene.node(position=(0, 0, 10)), self.scene.node(position=(0, 6, 10))]
        skin = self.scene.add({
            "bones": self.scene.array(bones),
            "baseGeometryBindTransform": matrix(x=100),
            "baseGeometryBindTransform-0": matrix(x=-100),
            "baseGeometryBindTransform-1": matrix(x=-100, y=1),
            "boneIndices": self.scene.source([(0, 1)] * 4, "<u2"),
            "boneWeights": self.scene.source([(1, 0), (1, 0), (0, 1), (0.5, 0.5)]),
        }, "SCNSkinner")
        self.scene.node(self.scene.geometry([self.hull()]), position=(0, 0, 77), skinner=skin)
        glb = self.run_tool()
        corners = glb.corners(glb.primitives[0])
        np.testing.assert_allclose(corners[1], [(0, 0, 10), (1, 8, 10), (0, 4.5, 10)], atol=1e-5)

    def test_merges_equal_vertices_but_not_those_with_another_normal(self):
        points = [SQUARE[i] for i in (0, 1, 2, 0, 2, 3)]
        elements = [self.scene.element(range(6), 2)]
        self.scene.node(self.scene.geometry([self.hull()], elements, points))
        self.scene.node(self.scene.geometry([self.hull()], elements, points, [(0, 0, 1)] * 3 + [(0, 1, 0)] * 3))
        glb = self.run_tool()
        self.assertEqual([len(glb.accessor(p["attributes"]["POSITION"])) for p in glb.primitives], [4, 6])
        for primitive in glb.primitives:
            np.testing.assert_allclose(glb.corners(primitive).reshape(6, 3), points)

    # --- The file ---

    def test_tells_nothing_about_the_computer(self):
        secret = "made by somebody in C:/Users/somebody"
        notes = PngImagePlugin.PngInfo()
        notes.add_itxt("XML:com.adobe.xmp", secret)
        self.picture("hull.png", (1, 2, 3), pnginfo=notes, icc_profile=secret.encode())
        self.scene.node(self.scene.geometry([self.scene.material(secret, diffuse="hull.png")]))
        glb = self.run_tool()
        data = (self.folder / "ship.glb").read_bytes()
        self.assertNotIn(b"somebody", data)
        self.assertNotIn(b"hull", data)
        self.assertNotIn(self.folder.name.encode(), data)
        self.assertEqual(glb.json["asset"], {"version": "2.0"})
        glb.image(glb.materials[0]["pbrMetallicRoughness"]["baseColorTexture"])
        for chunk in (b"XMP ", b"EXIF", b"ICCP"):
            self.assertNotIn(chunk, glb.bytes)


if __name__ == "__main__":
    unittest.main()
