#!/usr/bin/env python3
"""Generate consistent business identity and service references in existing JSON-LD."""
from __future__ import annotations

import argparse
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BLOCK = re.compile(
    r"(?P<open><script\b(?=[^>]*\s+type\s*=\s*['\"]application/ld\+json['\"])[^>]*>)"
    r"(?P<body>[\s\S]*?)(?P<close></script\s*>)",
    re.IGNORECASE,
)
CATEGORY_FIELDS = {"priceRange", "aggregateRating", "review", "geo", "hasMap"}

class Canonical(HTMLParser):
    def __init__(self, html: str) -> None:
        super().__init__()
        self.urls: list[str] = []
        self.feed(html)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = dict(attrs)
        if tag == "link" and "canonical" in (a.get("rel") or "").lower().split():
            self.urls.append(a.get("href") or "")

def nodes(obj: object) -> list[dict]:
    """Inspect entity nodes, not nested offer lists, questions or breadcrumbs."""
    if isinstance(obj, list):
        return [n for item in obj for n in nodes(item)]
    if not isinstance(obj, dict):
        return []
    if "@graph" in obj:
        return nodes(obj["@graph"])
    return [obj]

def transform(html: str, business: dict) -> str:
    canonical: str | None = None
    def render(match: re.Match[str]) -> str:
        nonlocal canonical
        original = match["body"]
        document = json.loads(original)
        changed = False
        for node in nodes(document):
            if node.get("@type") == "LocalBusiness" and (
                node.get("name") == business["name"] or node.get("@id") == business["@id"]
            ):
                # Keep site-wide facts common. Different service prices belong in existing
                # Service Offers and should not compete on one shared LocalBusiness node.
                updated = {
                    **{k: v for k, v in node.items() if k not in CATEGORY_FIELDS | {"sameAs"}},
                    **business,
                }
                if node != updated:
                    node.clear()
                    node.update(updated)
                    changed = True
            if node.get("@type") != "Service":
                continue
            provider = node.get("provider")
            if not isinstance(provider, dict) or (
                provider.get("@id") != business["@id"] and provider.get("name") != business["name"]
            ):
                continue
            if canonical is None:
                urls = Canonical(html).urls
                if len(urls) != 1 or not urls[0].startswith(business["url"]):
                    raise ValueError(f"Service page needs one canonical {business['url']} URL")
                canonical = urls[0]
            updated = {
                **node,
                "@id": canonical + "#service",
                "url": canonical,
                "provider": {"@id": business["@id"]},
            }
            if node != updated:
                node.clear()
                node.update(updated)
                changed = True
        if not changed:
            return match[0]
        rendered = json.dumps(document, ensure_ascii=False, indent=2).replace("</", "<\\/")
        return match["open"] + "\n" + rendered + "\n" + match["close"]
    return BLOCK.sub(render, html)

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="check without rewriting files")
    parser.add_argument("--root", type=Path, default=ROOT, help=argparse.SUPPRESS)
    args = parser.parse_args()
    root = args.root.resolve()
    business = json.loads((root / "data/business-schema.json").read_text(encoding="utf-8"))
    if (
        set(business["address"]) - {"@type", "addressLocality", "addressRegion", "addressCountry"}
        or CATEGORY_FIELDS & business.keys()
    ):
        parser.error("Business config must not publish private address fields or self-serving reviews")
    dirty = []
    for page in sorted(root.glob("*.html")):
        try:
            html = page.read_bytes().decode("utf-8")
            normalized = transform(html, business)
        except (ValueError, KeyError) as exc:
            print(f"{page.name}: {exc}", file=sys.stderr)
            return 1
        if normalized != html:
            dirty.append(page.name)
            if not args.check:
                if page.read_bytes() != html.encode("utf-8"):
                    print(f"{page.name} changed concurrently; regenerate after edits", file=sys.stderr)
                    return 1
                page.write_bytes(normalized.encode("utf-8"))
    print(f"Business schema: {len(dirty)} pages {'need generation' if args.check else 'updated'}"
          + (f" ({', '.join(dirty)})" if dirty else ""))
    return int(args.check and bool(dirty))

if __name__ == "__main__":
    sys.exit(main())
