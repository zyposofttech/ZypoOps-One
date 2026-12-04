"""Verify historical evidence bytes in a checkout, a Git ZIP, or a canonical tree."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
from zipfile import ZipFile


def verify(read):
    audit = "docs/audit/"
    reports = {
        "O1-Sprint-2-Independent-Audit.md": "b0e5d99bc3c6d7d26b01065e2be2d192795ba4727bbb36be321352a986eb2df6",
        "O1-Sprint-2R-Independent-Acceptance.md": "bb92034aaae3a229fb9cc8fd9b628ff0a6e79178d029ec9bec55208ca03d3e57",
        "O1-Sprint-3-Independent-Audit.md": "d02c1987bb0510e3a5d30bfeb7acd806e7cb6946f83bfa2bc562541c360e81db",
        "O1-Sprint-3R-Independent-Reaudit.html": "28bc26dbcac5dff48ffe976bf9847fddfc91d1fa0bf79392794b8d5bf319a018",
    }
    expected = {audit + name: digest for name, digest in reports.items()}
    for group, count in [("2r", 42), ("3", 30), ("3r", 33)]:
        prefix = audit + "sprint-" + group + "-evidence/"
        rows = json.loads(read(prefix + "index.json"))["runs"]
        if len(rows) != count or len({row["log"] for row in rows}) != count:
            raise ValueError("Unexpected register size for " + group)
        expected.update({prefix + row["log"]: row["sha256"] for row in rows})
    for name, digest in expected.items():
        if hashlib.sha256(read(name)).hexdigest() != digest:
            raise ValueError("Checksum mismatch: " + name)
    print("PASS 42/42 Sprint 2R, 30/30 Sprint 3, 33/33 Sprint 3R, 4/4 audit archives")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--checkout", type=Path)
    mode.add_argument("--archive", type=Path)
    mode.add_argument("--tree")
    args = parser.parse_args()
    if args.archive:
        with ZipFile(args.archive) as archive:
            verify(archive.read)
    elif args.tree:
        verify(lambda name: subprocess.check_output(["git", "cat-file", "blob", args.tree + ":" + name]))
    else:
        verify(lambda name: (args.checkout / name).read_bytes())
