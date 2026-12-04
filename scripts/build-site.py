#!/usr/bin/env python3
"""Regenerate or verify the checked-in HTML of this static Vercel site.

There are no third-party build dependencies. HTML stays fully rendered for
search engines and visitors who disable JavaScript. Production can serve these
same root files without a Vercel Build Command or Output Directory override.
"""
from __future__ import annotations

import argparse
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
GENERATORS = (
    "apply-pricing.py",
    "apply-testimonials.py",
    "apply-chrome.py",
    "apply-canonicals.py",
    "apply-business-schema.py",
)


def run(*args: str) -> None:
    print("+", " ".join(args), flush=True)
    subprocess.run(args, cwd=ROOT, check=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true",
                        help="fail on stale generated HTML; never write files")
    flags = parser.parse_args()
    node = shutil.which("node")
    if not node:
        parser.error("Node.js is required to lint the JS and run the mocked portal tests")

    try:
        for name in GENERATORS:
            if flags.check:
                run(sys.executable, f"scripts/{name}", "--check")
            else:
                run(sys.executable, f"scripts/{name}")
        run(sys.executable, "scripts/validate-site.py")
        files = [*ROOT.glob("*.js")]
        for directory in ("api", "lib", "scripts"):
            files.extend((ROOT / directory).rglob("*.js"))
            files.extend((ROOT / directory).rglob("*.cjs"))
            files.extend((ROOT / directory).rglob("*.mjs"))
        for path in sorted(set(files)):
            run(node, "--check", path.relative_to(ROOT).as_posix())
        run(node, "scripts/test-accounts.cjs")
        run(node, "scripts/test-mowing-pricing.cjs")
        run(node, "scripts/test-google-review-feed.cjs")
        run(node, "scripts/test-lead-events.cjs")
        run(sys.executable, "scripts/test-business-schema.py")
    except subprocess.CalledProcessError as exc:
        return exc.returncode or 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
