#!/usr/bin/env python3
"""Render the reusable mowing estimator and its shared config as CSP-safe HTML."""
import argparse
import hashlib
import html
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
PAGES = {
    "index.html": ("weekly", "#contact"),
    "lawn-mowing-indianapolis.html": ("weekly", "#quoteForm"),
    "one-time-lawn-mowing-indianapolis.html": ("single", "/?schedule=one-time#contact"),
    "lawn-mowing-speedway.html": ("weekly", "/?city=Speedway#contact"),
    "lawn-care-indianapolis-in.html": ("weekly", "/#contact"),
}


def stamp(source, region, value):
    pattern = re.compile(rf'(<!-- lx:{region} -->).*?(<!-- /lx:{region} -->)', re.S)
    output, count = pattern.subn(lambda match: f"{match[1]}\n{value}\n{match[2]}", source)
    if count != 1:
        raise ValueError(f"expected one {region} region, found {count}")
    return output


def asset(name):
    version = hashlib.sha256((ROOT / name).read_bytes()).hexdigest()[:12]
    return f"/{name}?v={version}"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    data = json.loads((ROOT / "lib/mowing-pricing.json").read_text())
    leaves = data["estimatorAddOns"]["lightLeaves"]["estimate"]
    # Safety: bundle pricing is deliberately pending, never accidentally free.
    if data["estimatorAddOns"]["gutters"]["estimate"] is not None:
        raise SystemExit("Gutter bundle pricing changed: update the estimator's request-only UI and calculations together.")
    pricing = {"yards": {key: {field: value[field] for field in ("weekly", "single", "openEnded")}
                         for key, value in data["yards"].items()},
               "overgrowth": data["overgrowthEstimate"], "lightLeaves": leaves}
    homepage = (ROOT / "index.html").read_text()
    endpoint, = re.findall(r'<form\b[^<>]*data-service-quote-form action="(https://formspree\.io/f/[a-z0-9]+)"', homepage)
    template = (ROOT / "scripts/templates/quote-estimator.html").read_text().rstrip()
    edits = []
    for name, (frequency, fallback) in PAGES.items():
        path = ROOT / name
        source = path.read_bytes().decode()
        outside = stamp(source, "quote-estimator-assets", "")
        handler = "" if re.search(r'<script src="/service-pages\.js(?:\?[^"]*)?"', outside) else (
            f'\n<script src="{asset("service-pages.js")}" defer></script>')
        output = stamp(source, "quote-estimator-assets",
                       f'<link rel="stylesheet" href="{asset("quote-estimator.css")}" />'
                       f'{handler}\n<script src="{asset("quote-estimator.js")}" defer></script>')
        output = re.sub(r'(?<=<script src=")/service-pages\.js(?:\?[^"]*)?', asset("service-pages.js"), output)
        context = dict(pricing=json.dumps(pricing, separators=(",", ":")), frequency=frequency,
                       fallback=fallback, weekly_checked=" checked" if frequency == "weekly" else "",
                       single_checked=" checked" if frequency == "single" else "",
                       overgrowth=f"${pricing['overgrowth']}", light_leaves=f"${leaves}",
                       endpoint=endpoint, route="/" if name == "index.html" else f"/{path.stem}")
        output = stamp(output, "quote-estimator", template.format(**{
            key: html.escape(value, quote=True) for key, value in context.items()
        }))
        if output != source:
            edits.append((path, output))
    if args.check and edits:
        raise SystemExit("Stale estimator: " + ", ".join(p.name for p, _ in edits))
    for path, output in edits:
        path.write_bytes(output.encode())
    print(f"Quote estimator: {len(PAGES)} pages checked.")


if __name__ == "__main__":
    main()
