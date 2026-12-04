#!/usr/bin/env python3
"""Render the site's shared navigation and footer into tracked static HTML.

Source templates live under scripts/templates. No JavaScript or server-side
includes are required to display the generated crawlable header and footer.
Only the two delimited regions are replaced in each marketing/content page.
Run this script after template changes, or pass --check to detect drift.
"""
import argparse
import html
import re
import sys
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
ROOT = SCRIPTS.parent

# These independent/utility screens do not use the marketing shell. Keep the
# account and owner screens, the voice widget route, and GoldKnock's
# standalone brand shell intact. The Google file is a token.
UTILITY_PAGES = {
    "account.html",
    "owner-square.html",
    "talk-to-rook.html",
    "goldknock-coming-soon.html",
}

# Preserve the landing-page-to-form context the existing mobile CTA carries.
CTA_ROUTES = {
    "lawn-mowing-avon.html": ("/?city=Avon#contact", "Free Quote"),
    "lawn-mowing-brownsburg.html": ("/?city=Brownsburg#contact", "Free Quote"),
    "lawn-mowing-plainfield.html": ("/?city=Plainfield#contact", "Free Quote"),
    "lawn-mowing-speedway.html": ("/?city=Speedway#contact", "Free Quote"),
    "one-time-lawn-mowing-indianapolis.html": ("/?schedule=one-time#contact", "Free Quote"),
    "overgrown-lawn-mowing-indianapolis.html": ("/?overgrown=1#contact", "Free Quote"),
    "spring-cleanup.html": ("#contact", "Join Spring List"),
    "subcontractors-2027.html": ("#contact", "Apply"),
}


def has_id(page: str, value: str) -> bool:
    return bool(re.search(r'(?:^|[\s<])id\s*=\s*([\'\"])' + re.escape(value) + r'\1', page))


def quote_for(name: str, page: str) -> tuple[str, str]:
    if name in CTA_ROUTES:
        link, label = CTA_ROUTES[name]
    elif has_id(page, "contact"):
        link, label = "#contact", "Free Quote"
    elif has_id(page, "quoteForm"):
        link, label = "#quoteForm", "Free Quote"
    else:
        link, label = "/#contact", "Free Quote"
    if link.startswith("#") and not has_id(page, link[1:]):
        raise ValueError(f"missing CTA destination {link}")
    return link, label


def stamp(page: str, name: str, block: str) -> str:
    start, end = f"<!-- lx:{name} -->", f"<!-- /lx:{name} -->"
    if page.count(start) != 1 or page.count(end) != 1:
        raise ValueError(f"expected exactly one lx:{name} marker pair")
    before, rest = page.split(start, 1)
    if end not in rest:
        raise ValueError(f"lx:{name} markers are out of order")
    return f"{before}{start}\n{block}\n{end}{rest.split(end, 1)[1]}"


def prepare_confirmation(page: str) -> str:
    """Adopt the branded noindex confirmation into the shared shell."""
    header = "<!-- lx:header -->"
    footer = "<!-- lx:footer -->"
    if header not in page and footer not in page:
        if page.count("<main ") != 1 or page.count("</main>") != 1:
            raise ValueError("cannot find unique confirmation main element")
        page = page.replace("<main ", f"{header}\n<!-- /lx:header -->\n<main ", 1)
        page = page.replace("</main>", f"</main>\n{footer}\n<!-- /lx:footer -->", 1)
    if not re.search(r'<script\b[^>]+src="[^"]*/luxe\.js(?:\?[^"]*)?"', page):
        if page.count("</body>") != 1:
            raise ValueError("cannot find unique confirmation body close")
        page = page.replace("</body>", '<script src="/luxe.js" defer></script>\n</body>', 1)
    return page


def main() -> int:
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--root", type=Path, default=ROOT, help="directory of static pages (defaults to repository root)")
    cli.add_argument("--check", action="store_true", help="detect stale generated HTML without writing files")
    options = cli.parse_args()
    header = (SCRIPTS / "templates/header.html").read_text(encoding="utf-8").rstrip("\n")
    footer = (SCRIPTS / "templates/footer.html").read_text(encoding="utf-8").rstrip("\n")
    pages = [
        p for p in sorted(options.root.glob("*.html"))
        if p.name not in UTILITY_PAGES and not re.fullmatch(r"google[a-z0-9]+\.html", p.name)
    ]
    if not pages:
        print(f"No marketing pages found under {options.root}", file=sys.stderr)
        return 1

    edits = []
    failures = []
    for path in pages:
        # Read bytes so the regions outside of our markers are not normalized.
        original = path.read_bytes().decode("utf-8")
        try:
            page = prepare_confirmation(original) if path.name == "thank-you.html" else original
            if not has_id(page, "main"):
                raise ValueError('missing skip-link target #main')
            url, label = quote_for(path.name, page)
            rendered = stamp(stamp(page, "header", header), "footer", footer.format(
                QUOTE_URL=html.escape(url, quote=True),
                QUOTE_LABEL=html.escape(label),
            ))
            if original != rendered:
                edits.append((path, rendered))
        except ValueError as error:
            failures.append(f"{path.name}: {error}")

    if failures:
        print("\n".join(failures), file=sys.stderr)
        return 1
    if options.check and edits:
        print("Stale shared chrome: " + ", ".join(path.name for path, _ in edits), file=sys.stderr)
        return 1
    for path, rendered in edits:
        path.write_bytes(rendered.encode("utf-8"))
        print(f"updated {path.name}")
    print(f"Shared chrome: {len(pages)} marketing/content pages checked.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
