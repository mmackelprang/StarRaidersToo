#!/usr/bin/env python3
"""
scn2glb.py - Convert a SceneKit scene (.scn) of the iOS game to one glTF 2.0 file (.glb)

    python tools/scn2glb.py <ZylonDefenders/zylons>/HumonScout.scn public/models/scout.glb --max-texture 1024

The file gets every visible mesh that has a material, in its rest pose, with one primitive per element and all
transforms baked in, so it needs neither nodes nor bones. Textures are looked for beside the scene. They are
stored as WebP (EXT_texture_webp). No name, path or other metadata of the originals gets into the file.

A .scn file is a binary property list of NSKeyedArchiver, so this needs no Mac. It needs numpy and Pillow.
Not supported: parametric shapes such as SCNBox, concave polygons, the pivot of a node, morphing and animation.

Tests: python -m unittest discover -s tools
"""

import argparse
import io
import json
import plistlib
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

# For the Phong materials of the Scout, which has no maps for them: painted metal
METALLIC, ROUGHNESS = 0.35, 0.45

FLOAT, UINT16, UINT32 = 5126, 5123, 5125
ARRAY_BUFFER, ELEMENT_ARRAY_BUFFER = 34962, 34963
LINEAR, LINEAR_MIPMAP_LINEAR = 9729, 9987


class Archive:
    """The objects of an NSKeyedArchiver file. They refer to each other by UID"""

    def __init__(self, path):
        with open(path, "rb") as file:
            self.objects = plistlib.load(file)["$objects"]

    def get(self, value):
        if isinstance(value, plistlib.UID):
            value = self.objects[value.data]
        return None if isinstance(value, str) and value == "$null" else value

    def classname(self, value):
        value = self.get(value)
        return self.get(value["$class"])["$classname"] if isinstance(value, dict) and "$class" in value else ""

    def _collection(self, value, name):
        """What an array or a dictionary has under NS.<name>s, or one by one under NS.<name>.0, NS.<name>.1 and so on"""
        value = self.get(value) or {}
        if f"NS.{name}s" in value:
            return value[f"NS.{name}s"]
        found = []
        while f"NS.{name}.{len(found)}" in value:
            found.append(value[f"NS.{name}.{len(found)}"])
        return found

    def references(self, array):
        return self._collection(array, "object")

    def list(self, array):
        return [self.get(item) for item in self.references(array)]

    def dict(self, dictionary):
        keys = [self.get(key) for key in self._collection(dictionary, "key")]
        return dict(zip(keys, self.list(dictionary)))

    def bytes(self, value):
        value = self.get(value)
        if isinstance(value, dict):
            value = value.get("NS.data", value.get("NS.bytes"))
        return value or b""


# --- Meshes ---

def vector(node, key, default):
    return np.frombuffer(node[key], "<f4").astype(float) if key in node else np.array(default, float)


def local_transform(node):
    """Of a SCNNode, for column vectors"""
    *axis, angle = vector(node, "rotation", (0, 0, 0, 0))
    turn = np.eye(3)
    length = np.linalg.norm(axis)
    if length > 1e-6:
        x, y, z = np.array(axis) / length
        cross = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
        turn += np.sin(angle) * cross + (1 - np.cos(angle)) * cross @ cross
    matrix = np.eye(4)
    matrix[:3, :3] = turn * vector(node, "scale", (1, 1, 1))
    matrix[:3, 3] = vector(node, "position", (0, 0, 0))
    return matrix


def stored_matrix(data):
    """SceneKit stores its matrices for row vectors"""
    return np.frombuffer(data, "<f4").reshape(4, 4).T.astype(float)


def read_source(archive, source):
    """[vector, component] of a SCNGeometrySource"""
    kind = np.dtype({(True, 4): "<f4", (False, 4): "<u4", (False, 2): "<u2", (False, 1): "u1"}[
        source.get("floatComponents", True), source["bytesPerComponent"]])
    shape = source["vectorCount"], source["componentsPerVector"]
    strides = source["dataStride"], kind.itemsize
    return np.ndarray(shape, kind, archive.bytes(source["data"]), source.get("dataOffset", 0), strides).copy()


def read_triangles(archive, element):
    """[triangle, corner] of a SCNGeometryElement, as numbers of vertices"""
    data = archive.bytes(element.get("elementData", element.get("data")))
    numbers = np.frombuffer(data, {1: "u1", 2: "<u2", 4: "<u4"}[element["bytesPerIndex"]]).astype(np.int64)
    count = element["primitiveCount"]
    if element["primitiveType"] == 0:
        return numbers[:3 * count].reshape(-1, 3)
    if element["primitiveType"] != 4:
        raise ValueError(f"Primitives of type {element['primitiveType']} are not supported")
    # Polygons: first how many corners each of them has, then the corners of all. Each becomes a fan
    sizes, corners = numbers[:count], numbers[count:]
    starts = np.cumsum(sizes) - sizes
    fans = np.maximum(sizes - 2, 0)
    first = np.repeat(starts, fans)
    step = np.arange(fans.sum()) - np.repeat(np.cumsum(fans) - fans, fans)
    return corners[np.stack([first, first + step + 1, first + step + 2], axis=1)]


def transform(matrix, points, normals):
    return points @ matrix[:3, :3].T + matrix[:3, 3], normals @ np.linalg.inv(matrix[:3, :3])


def rest_pose(archive, skinner, points, normals, world):
    """Points and normals where the bones hold them"""
    indices = read_source(archive, archive.get(skinner["boneIndices"]))
    weights = read_source(archive, archive.get(skinner["boneWeights"]))
    base = stored_matrix(skinner["baseGeometryBindTransform"])
    posed_points, posed_normals = np.zeros_like(points), np.zeros_like(normals)
    for i, bone in enumerate(archive.references(skinner["bones"])):
        weight = np.where(indices == i, weights, 0).sum(axis=1, keepdims=True)
        matrix = world[bone.data] @ stored_matrix(skinner[f"baseGeometryBindTransform-{i}"]) @ base
        by_bone = transform(matrix, points, normals)
        posed_points += weight * by_bone[0]
        posed_normals += weight * by_bone[1]
    return posed_points, posed_normals


def visible_nodes(archive):
    """All nodes that are shown, and the transform of each to the scene by the number of its object"""
    scene = next(o for o in archive.objects if archive.classname(o) == "SCNScene")
    nodes, world = [], {}

    def visit(reference, parent):
        node = archive.get(reference)
        if not isinstance(node, dict) or node.get("hidden"):
            return
        world[reference.data] = parent @ local_transform(node)
        nodes.append((node, world[reference.data]))
        for child in archive.references(node.get("childNodes")):
            visit(child, world[reference.data])

    # Some programs have z up. SceneKit does not mind, so there such a ship lies on its face
    upright = np.eye(4)
    if vector(scene, "upAxis", (0, 1, 0))[2] > 0.5:
        upright[1:3, 1:3] = (0, 1), (-1, 0)
    visit(scene["rootNode"], upright)
    return nodes, world


def read_meshes(archive):
    """Yields (vertices, triangles, material) for each element. A vertex is a point, its normal and its place in the texture"""
    nodes, world = visible_nodes(archive)
    for node, matrix in nodes:
        geometry = archive.get(node.get("geometry"))
        materials = archive.list(geometry.get("materials")) if geometry else []
        if not materials:
            continue
        points, normals, uvs = (read_source(archive, archive.list(geometry["kGeometrySourceSemantic" + semantic])[0]).astype(float)
                                for semantic in ("Vertex", "Normal", "Texcoord"))
        skinner = archive.get(node.get("skinner"))
        if skinner:
            points, normals = rest_pose(archive, skinner, points, normals, world)
        else:
            points, normals = transform(matrix, points, normals)
        normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
        is_mirrored = not skinner and np.linalg.det(matrix[:3, :3]) < 0
        for i, element in enumerate(archive.list(geometry["elements"])):
            triangles = read_triangles(archive, element)
            yield (*merge(np.hstack([points, normals, uvs]).astype("<f4"), triangles[:, ::-1] if is_mirrored else triangles),
                   materials[i % len(materials)])


def merge(vertices, triangles):
    """Only the vertices in use, and equal ones only once, in the order in which the triangles need them"""
    used = vertices[triangles.ravel()] + 0.0  # There is also a negative zero
    _, first, number = np.unique(used, axis=0, return_index=True, return_inverse=True)
    order = np.argsort(first)
    place = np.empty_like(order)
    place[order] = np.arange(len(order))
    return used[first[order]], place[number.ravel()].reshape(-1, 3)


# --- Textures ---

class Textures:
    """The pictures of a folder, ready for glTF, each as the bytes of a WebP file"""

    def __init__(self, folder, max_size):
        self.folder, self.max_size = folder, max_size

    def find(self, path):
        """The PNG is the original of a JPG with the same name"""
        file = self.folder / path
        original = file.with_suffix(".png")
        if original.exists():
            return original
        if not file.exists():
            raise FileNotFoundError(f"The scene needs the texture {path}, and it is not beside it")
        return file

    def beside(self, colour, *parts):
        """The map of the same surface: Ship_Metallic.png beside Ship_BaseColor.png. Scenes do not name all of them"""
        name, is_part, _ = colour.stem.rpartition("_")
        files = [colour.with_name(f"{name}_{part}.png") for part in parts] if is_part else []
        return next((file for file in files if file.exists()), None)

    def picture(self, file, quality=90):
        return self._encode(Image.open(file).convert("RGB"), quality)

    def normals(self, file):
        image = np.array(Image.open(file).convert("RGB"))
        if green_points_down(image):
            image[..., 1] = 255 - image[..., 1]
        return self._encode(Image.fromarray(image), 95)

    def surface(self, occlusion, roughness, metal):
        """Red, green and blue, as glTF wants them"""
        size = Image.open(roughness).size
        channels = [self._grey(file).resize(size) if file else Image.new("L", size, 255) for file in (occlusion, roughness, metal)]
        return self._encode(Image.merge("RGB", channels), 90)

    @staticmethod
    def _grey(file):
        image = Image.open(file)
        if image.mode.startswith("I"):  # 16 bits, which convert() would cut off at 255
            image = Image.fromarray((np.asarray(image).astype(np.uint32) >> 8).astype(np.uint8))
        return image.convert("L")

    def _encode(self, image, quality):
        scale = min(1, self.max_size / max(image.size))
        if scale < 1:
            image = image.resize([max(1, round(side * scale)) for side in image.size], Image.LANCZOS)
        # Only the pixels: Pillow would copy notes and profiles of the original
        clean = Image.fromarray(np.asarray(image))
        file = io.BytesIO()
        clean.save(file, "WEBP", quality=quality, method=6)
        return file.getvalue()


def green_points_down(normal_map):
    """
    Whether green means down, as in DirectX, and not up, as in glTF. A normal map does not say it, but it belongs to a
    surface with heights, and there the slope to the right changes downwards as the slope down changes to the right.
    With the wrong sign it does the opposite. Each part of the map votes, because parts may come from elsewhere.
    """
    x, y, z = np.moveaxis(normal_map.astype(np.float32) / 127.5 - 1, -1, 0)
    z = np.maximum(z, 0.3)
    right, down_if_up = -x / z, y / z
    agreement = (right[2:, 1:-1] - right[:-2, 1:-1]) * (down_if_up[1:-1, 2:] - down_if_up[1:-1, :-2])
    tile = max(8, len(normal_map) // 16)
    votes = [np.sign(agreement[y:y + tile, x:x + tile].sum())
             for y in range(0, agreement.shape[0], tile) for x in range(0, agreement.shape[1], tile)]
    return sum(votes) < 0


# --- The file ---

class Glb:
    def __init__(self):
        self.binary = bytearray()
        self.views, self.accessors, self.images, self.materials, self.primitives = [], [], [], [], []

    def _view(self, data, **more):
        self.binary.extend(b"\0" * (-len(self.binary) % 4))
        self.views.append({"buffer": 0, "byteOffset": len(self.binary), "byteLength": len(data), **more})
        self.binary.extend(data)
        return len(self.views) - 1

    def _accessor(self, values, kind, component, target, **more):
        self.accessors.append({"bufferView": self._view(values.tobytes(), target=target), "componentType": component,
                               "count": len(values), "type": kind, **more})
        return len(self.accessors) - 1

    def add_texture(self, webp):
        self.images.append({"bufferView": self._view(webp), "mimeType": "image/webp"})
        return {"index": len(self.images) - 1}

    def add_primitive(self, vertices, triangles, material):
        points, normals, uvs = vertices[:, :3], vertices[:, 3:6], vertices[:, 6:]
        is_small = len(vertices) < 0xFFFF
        self.primitives.append({
            "attributes": {
                "POSITION": self._accessor(points, "VEC3", FLOAT, ARRAY_BUFFER, min=points.min(0).tolist(), max=points.max(0).tolist()),
                "NORMAL": self._accessor(normals, "VEC3", FLOAT, ARRAY_BUFFER),
                "TEXCOORD_0": self._accessor(uvs, "VEC2", FLOAT, ARRAY_BUFFER),
            },
            "indices": self._accessor(triangles.astype("<u2" if is_small else "<u4").ravel(), "SCALAR",
                                      UINT16 if is_small else UINT32, ELEMENT_ARRAY_BUFFER),
            "material": material,
        })

    def save(self, path):
        extension = "EXT_texture_webp"
        self.binary.extend(b"\0" * (-len(self.binary) % 4))
        text = json.dumps({
            "asset": {"version": "2.0"},
            "extensionsUsed": [extension], "extensionsRequired": [extension],
            "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0}], "meshes": [{"primitives": self.primitives}],
            "materials": self.materials,
            "textures": [{"sampler": 0, "extensions": {extension: {"source": i}}} for i in range(len(self.images))],
            "samplers": [{"magFilter": LINEAR, "minFilter": LINEAR_MIPMAP_LINEAR}],
            "images": self.images, "accessors": self.accessors, "bufferViews": self.views,
            "buffers": [{"byteLength": len(self.binary)}],
        }, separators=(",", ":")).encode()
        text += b" " * (-len(text) % 4)
        chunks = b"".join(struct.pack("<I4s", len(data), kind) + data for kind, data in ((b"JSON", text), (b"BIN\0", self.binary)))
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(struct.pack("<4sII", b"glTF", 2, 12 + len(chunks)) + chunks)


def texture_path(archive, material, channel):
    image = archive.dict((archive.get(material.get(channel)) or {}).get("image"))
    return image.get("path")


def gltf_material(glb, textures, colour, normal, glow):
    file = textures.find(colour)
    material = {"pbrMetallicRoughness": {"baseColorTexture": glb.add_texture(textures.picture(file))}}
    pbr = material["pbrMetallicRoughness"]
    metal, roughness = textures.beside(file, "Metallic", "Metal"), textures.beside(file, "Roughness")
    if metal and roughness:
        occlusion = textures.beside(file, "AO")
        surface = glb.add_texture(textures.surface(occlusion, roughness, metal))
        pbr.update(metallicRoughnessTexture=surface, metallicFactor=1, roughnessFactor=1)
        if occlusion:
            material["occlusionTexture"] = surface
    else:
        pbr.update(metallicFactor=METALLIC, roughnessFactor=ROUGHNESS)
    if normal:
        material["normalTexture"] = glb.add_texture(textures.normals(textures.find(normal)))
    if glow:
        material["emissiveTexture"] = glb.add_texture(textures.picture(textures.find(glow)))
        material["emissiveFactor"] = [1, 1, 1]
    return material


def convert(source, target, max_texture):
    archive, glb, textures = Archive(source), Glb(), Textures(source.parent, max_texture)
    material_numbers = {}
    for vertices, triangles, material in read_meshes(archive):
        paths = tuple(texture_path(archive, material, channel) for channel in ("diffuse", "normal", "emission"))
        if paths not in material_numbers:
            material_numbers[paths] = len(glb.materials)
            glb.materials.append(gltf_material(glb, textures, *paths))
        glb.add_primitive(vertices, triangles, material_numbers[paths])
        print(f"  {3 * len(triangles)} corners, {len(vertices)} vertices, {len(triangles)} triangles")
    if not glb.primitives:
        raise ValueError(f"{source.name} has no visible mesh with a material")
    glb.save(target)
    corners = np.array([[glb.accessors[p["attributes"]["POSITION"]][end] for p in glb.primitives] for end in ("min", "max")])
    print(f"{target.name}: {target.stat().st_size} bytes, from {corners[0].min(0).round(3)} to {corners[1].max(0).round(3)}")


def main():
    parser = argparse.ArgumentParser(description="Convert a SceneKit scene to glTF")
    parser.add_argument("source", type=Path, help="the .scn file, with its textures beside it")
    parser.add_argument("target", type=Path, help="the .glb file to write")
    parser.add_argument("--max-texture", type=int, default=2048, metavar="PIXELS", help="largest side of a texture (default %(default)s)")
    options = parser.parse_args()
    convert(options.source, options.target, options.max_texture)
    return 0


if __name__ == "__main__":
    sys.exit(main())
