#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""双端共享文件一键同步与防漂移校验脚本。

以独立工作站 app/ 为单一事实源，自动同步至 dsh-plugin/runtime/vendor/app/ 与 dsh-plugin/runtime/。
用法：
  python scripts/sync_plugin.py          # 执行同步
  python scripts/sync_plugin.py --check  # 仅校验一致性，不一致时返回非零退出码
"""
from __future__ import annotations

import argparse
import hashlib
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

SYNC_PAIRS: tuple[tuple[str, str], ...] = (
    ("app/engine.py", "dsh-plugin/runtime/vendor/app/engine.py"),
    ("app/protocol.py", "dsh-plugin/runtime/vendor/app/protocol.py"),
    ("app/foreground.py", "dsh-plugin/runtime/vendor/app/foreground.py"),
    ("app/probe_camera.py", "dsh-plugin/runtime/vendor/app/probe_camera.py"),
    ("app/probe_camera.py", "dsh-plugin/runtime/probe_camera.py"),
    ("app/window_capture.py", "dsh-plugin/runtime/vendor/app/window_capture.py"),
    ("app/winrt_capture.py", "dsh-plugin/runtime/vendor/app/winrt_capture.py"),
    ("app/winrt_capture.py", "dsh-plugin/runtime/winrt_capture.py"),
    ("app/weights/u2netp.onnx", "dsh-plugin/runtime/vendor/app/weights/u2netp.onnx"),
    ("app/clinical_data/evidence.json", "dsh-plugin/runtime/evidence.json"),
    ("app/clinical_data/physician_rules.json", "dsh-plugin/runtime/physician_rules.json"),
    ("examples/measurement.json", "dsh-plugin/examples/measurement.json"),
)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def check_sync(root: Path = ROOT) -> list[str]:
    drifts: list[str] = []
    for src_rel, dst_rel in SYNC_PAIRS:
        src = root / src_rel
        dst = root / dst_rel
        if not src.exists():
            drifts.append(f"MISSING_SRC: {src_rel}")
            continue
        if not dst.exists():
            drifts.append(f"MISSING_DST: {dst_rel} (from {src_rel})")
            continue
        if sha256_file(src) != sha256_file(dst):
            drifts.append(f"DIFF: {src_rel} != {dst_rel}")
    return drifts


def apply_sync(root: Path = ROOT) -> list[str]:
    updated: list[str] = []
    for src_rel, dst_rel in SYNC_PAIRS:
        src = root / src_rel
        dst = root / dst_rel
        if not src.exists():
            raise FileNotFoundError(f"源文件不存在: {src}")
        dst.parent.mkdir(parents=True, exist_ok=True)
        if dst.exists() and sha256_file(src) == sha256_file(dst):
            continue
        shutil.copy2(src, dst)
        updated.append(f"{src_rel} -> {dst_rel}")
    return updated


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass
    parser = argparse.ArgumentParser(description="同步并校验 app/ 与 dsh-plugin/ 共享文件")
    parser.add_argument("--check", action="store_true", help="仅检查一致性，不写入文件")
    args = parser.parse_args(argv)

    if args.check:
        drifts = check_sync()
        if drifts:
            print("发现双端文件不一致：")
            for item in drifts:
                print(f"  - {item}")
            return 1
        print(f"双端同步一致（共核验 {len(SYNC_PAIRS)} 对文件）。")
        return 0

    updated = apply_sync()
    if updated:
        print(f"已同步 {len(updated)} 个文件：")
        for item in updated:
            print(f"  + {item}")
    else:
        print(f"全部 {len(SYNC_PAIRS)} 对文件已为最新，无需同步。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
