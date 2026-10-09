import os
import sys
import shutil
import tempfile
import unittest
import json
import time
from pathlib import Path
from unittest.mock import patch, MagicMock

# Import module under test
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / ".agent" / "scripts"))
import auto_preview

class TestAutoPreview(unittest.TestCase):
    def setUp(self):
        self.test_dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.test_dir)
        self.root = Path(self.test_dir)

        # Patch AGENT_DIR, PID_FILE, LOG_FILE in auto_preview
        self.agent_dir = self.root / ".agent"
        self.pid_file = self.agent_dir / "preview.pid"
        self.log_file = self.agent_dir / "preview.log"

        self.patchers = [
            patch.object(auto_preview, "AGENT_DIR", self.agent_dir),
            patch.object(auto_preview, "PID_FILE", self.pid_file),
            patch.object(auto_preview, "LOG_FILE", self.log_file),
            patch.object(auto_preview, "get_project_root", return_value=self.root),
        ]
        for p in self.patchers:
            p.start()

    def tearDown(self):
        for p in self.patchers:
            p.stop()

    def test_get_start_command_dev(self):
        pkg = self.root / "package.json"
        pkg.write_text(json.dumps({"scripts": {"dev": "vite"}}))

        cmd = auto_preview.get_start_command(self.root)
        self.assertIsNotNone(cmd)
        self.assertEqual(cmd[1:], ["run", "dev"])
        self.assertTrue(cmd[0].endswith("npm") or cmd[0].endswith("npm.cmd") or "npm" in cmd[0])

    def test_get_start_command_start_fallback(self):
        pkg = self.root / "package.json"
        pkg.write_text(json.dumps({"scripts": {"start": "node index.js"}}))

        cmd = auto_preview.get_start_command(self.root)
        self.assertIsNotNone(cmd)
        self.assertEqual(cmd[1:], ["run", "start"])

    def test_get_start_command_none(self):
        pkg = self.root / "package.json"
        pkg.write_text(json.dumps({"scripts": {}}))

        cmd = auto_preview.get_start_command(self.root)
        self.assertIsNone(cmd)

    @patch("subprocess.Popen")
    def test_start_server_executes_with_shell_false(self, mock_popen):
        pkg = self.root / "package.json"
        pkg.write_text(json.dumps({"scripts": {"dev": "vite"}}))

        mock_process = MagicMock()
        mock_process.pid = 12345
        mock_popen.return_value = mock_process

        auto_preview.start_server(port=4000)

        mock_popen.assert_called_once()
        _, kwargs = mock_popen.call_args
        self.assertFalse(kwargs.get("shell"), "shell parameter must be False")
        self.assertEqual(kwargs.get("cwd"), str(self.root))
        self.assertEqual(self.pid_file.read_text(), "12345")

    @patch("auto_preview.is_running")
    @patch("os.killpg")
    @patch("os.kill")
    def test_stop_server_posix(self, mock_kill, mock_killpg, mock_is_running):
        self.agent_dir.mkdir(parents=True, exist_ok=True)
        self.pid_file.write_text("12345")
        mock_is_running.side_effect = [True, False]

        with patch("sys.platform", "linux"):
            auto_preview.stop_server()

        mock_killpg.assert_called_with(12345, auto_preview.signal.SIGTERM)
        self.assertFalse(self.pid_file.exists())

if __name__ == "__main__":
    unittest.main()
