# -*- coding: utf-8 -*-
"""双端（app/ 与 dsh-plugin/）共享引擎、权重与循证数据一致性回归测试。"""
from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _load_sync_module():
    spec = importlib.util.spec_from_file_location("sync_plugin", ROOT / "scripts" / "sync_plugin.py")
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class PluginSyncTests(unittest.TestCase):
    def test_app_and_dsh_plugin_shared_files_in_sync(self) -> None:
        sync_mod = _load_sync_module()
        drifts = sync_mod.check_sync(ROOT)
        self.assertEqual(
            drifts,
            [],
            f"app/ 与 dsh-plugin/ 共享文件存在漂移，请运行 `python scripts/sync_plugin.py`：\n" + "\n".join(drifts),
        )


if __name__ == "__main__":
    unittest.main()
