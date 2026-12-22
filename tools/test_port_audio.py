"""Tests for port_audio.py: python -m unittest discover -s tools"""

import contextlib
import io
import subprocess
import tempfile
import unittest
from pathlib import Path

import port_audio


def tone(path: Path, sound: str = "aevalsrc='0.4*sin(2*PI*(300+200*t)*t)'", seconds: float = 0.8, *extra):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"{sound}:d={seconds}", *extra, str(path)], check=True)


class PortAudio(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.source, self.target = Path(folder.name, "ios"), Path(folder.name, "web")
        self.source.mkdir()
        self.target.mkdir()

    def run_tool(self, *arguments):
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            code = port_audio.main([arguments[0], "--source", str(self.source), "--target", str(self.target), *arguments[1:]])
        return code, output.getvalue()

    def test_converts_and_then_matches(self):
        for name in ("beep.aiff", "alpha 2.m4a", "hum.mp3"):
            tone(self.source / name)
        self.assertEqual(self.run_tool("check")[0], 1)
        self.assertEqual(self.run_tool("convert")[0], 0)
        self.assertEqual(self.run_tool("check")[0], 0)
        self.assertEqual(sorted(p.name for p in self.target.iterdir()), ["alpha_2.mp3", "beep.mp3", "hum.mp3"])
        self.assertEqual((self.target / "hum.mp3").read_bytes(), (self.source / "hum.mp3").read_bytes())

    def test_check_changes_nothing(self):
        tone(self.source / "beep.aiff")
        self.run_tool("check")
        self.assertEqual(list(self.target.iterdir()), [])

    def test_finds_another_sound_of_the_same_length(self):
        tone(self.source / "beep.aiff")
        tone(self.target / "beep.mp3", "aevalsrc='0.4*sin(2*PI*700*t)'")
        code, output = self.run_tool("check")
        self.assertEqual(code, 1)
        self.assertIn("different sound", output)

    def test_finds_a_wrong_length_and_level(self):
        tone(self.source / "long.aiff")
        tone(self.target / "long.mp3", seconds=0.5)
        tone(self.source / "loud.aiff")
        tone(self.target / "loud.mp3", "aevalsrc='0.1*sin(2*PI*(300+200*t)*t)'")
        output = self.run_tool("check")[1]
        self.assertIn("length 0.50 s, not 0.80 s", output)
        self.assertIn("dB too quiet", output)

    def test_finds_stereo_flattened_to_mono(self):
        stereo = "aevalsrc='0.4*sin(2*PI*(300+200*t)*t)|0.4*sin(2*PI*900*t)'"
        tone(self.source / "wide.aiff", stereo)
        tone(self.target / "wide.mp3", stereo, 0.8, "-ac", "1")
        self.assertIn("different sound", self.run_tool("check")[1])
        self.assertEqual(self.run_tool("convert")[0], 0)

    def test_mono_matches_stereo_with_equal_sides(self):
        tone(self.source / "same.aiff", "aevalsrc='0.4*sin(600*t)|0.4*sin(600*t)'")
        tone(self.target / "same.mp3", "aevalsrc='0.4*sin(600*t)'")
        self.assertEqual(self.run_tool("check")[0], 0)

    def test_prefers_the_format_that_the_ios_game_loads(self):
        tone(self.source / "photon_sound.mp3")
        tone(self.source / "photon_sound.m4a")
        self.assertEqual(port_audio.find_originals(self.source)["photon_sound"].suffix, ".m4a")

    def test_a_broken_file_is_a_difference(self):
        tone(self.source / "beep.aiff")
        (self.target / "beep.mp3").write_bytes(b"not a sound")
        code, output = self.run_tool("check")
        self.assertEqual(code, 1)
        self.assertIn("cannot be decoded", output)

    def test_without_originals_nothing_is_decided(self):
        with self.assertRaises(port_audio.CannotRun):
            self.run_tool("check")


if __name__ == "__main__":
    unittest.main()
