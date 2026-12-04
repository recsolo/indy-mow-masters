#!/usr/bin/env python3
"""Render the site's shared navigation and footer into tracked static HTML.

Source templates live under scripts/templates. No JavaScript or server-side
includes are required to display the generated crawlable header and footer.
Only the two delimited regions and mobile-contact setup are managed.
Run this script after template changes, or pass --check to detect drift.
"""
import argparse
import html
import re
import sys
from pathlib import Path
from urllib.parse import quote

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

SMS_RECIPIENT = "+13175142861"
SMS_DEFAULT = "Hi Indy Mow Masters! I'd like a lawn mowing quote. Here's a photo of my lawn."
SMS_BODIES = {
    "gutter-cleaning.html": "Hi Indy Mow Masters! I'd like a one-story gutter cleaning quote. Here's a photo of my gutters.",
    "spring-cleanup.html": "Hi Indy Mow Masters! I'd like to join the 2027 Spring Cleanup list. Here's a photo of my yard.",
    "mulch-installation-indianapolis.html": "Hi Indy Mow Masters! I'd like a quote for mulch installation or a bed refresh. Here's a photo of my beds.",
    "leaf-cleanup.html": "Hi Indy Mow Masters! I'd like a leaf cleanup quote. Here's a photo of the area.",
    "rental-listing-cleanup-indianapolis.html": "Hi Indy Mow Masters! I'd like a rental or listing yard cleanup quote. Here's a property photo and my deadline.",
    "yard-cleanup-indianapolis.html": "Hi Indy Mow Masters! I'd like a yard cleanup quote. Here's a photo of the area.",
    "drainage-cleanup-indianapolis.html": "Hi Indy Mow Masters! I'd like a drainage cleanup quote. Here's a photo of the area.",
    "weed-pulling-indianapolis.html": "Hi Indy Mow Masters! I'd like a hand weeding quote. Here's a photo of the area.",
}
MOBILE_ASSETS = """<!-- lx:mobile-contact -->
<link rel="stylesheet" href="/mobile-contact.css" />
<script src="/lead-events.js" defer></script>
<script src="/mobile-contact.js?v=lead-events-1" defer></script>
<!-- /lx:mobile-contact -->"""


def prepare_mobile_contact(page: str) -> str:
    # Safari can use its real safe-area insets; this is idempotent and does not
    # constrain zoom. Only pages with the shared marketing chrome get the bar.
    html_tag = re.search(r"<html\b[^>]*>", page, re.I)
    if not html_tag:
        raise ValueError("missing html element")
    if " data-imm-mobile-contact" not in html_tag.group():
        page = page[:html_tag.end() - 1] + " data-imm-mobile-contact" + page[html_tag.end() - 1:]

    viewport = re.compile(
        r'(<meta\b[^<>]*\bname="viewport"[^<>]*\bcontent=")([^"]+)(")', re.I
    )

    def with_viewport_fit(match: re.Match) -> str:
        settings = [
            item.strip() for item in match[2].split(",")
            if not item.strip().lower().startswith("viewport-fit=")
        ]
        return match[1] + ", ".join(settings + ["viewport-fit=cover"]) + match[3]

    page, count = viewport.subn(with_viewport_fit, page)
    if count != 1:
        raise ValueError("expected one viewport meta tag")
    if "<!-- lx:mobile-contact -->" in page or "<!-- /lx:mobile-contact -->" in page:
        block = MOBILE_ASSETS.split("\n", 1)[1].rsplit("\n", 1)[0]
        return stamp(page, "mobile-contact", block)
    if page.count("</head>") != 1:
        raise ValueError("expected one head close tag")
    return page.replace("</head>", MOBILE_ASSETS + "\n</head>", 1)


def has_id(page: str, value: str) -> bool:
    return bool(re.search(r'(?:^|[\s<])id\s*=\s*([\'\"])' + re.escape(value) + r'\1', page))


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
            page = prepare_mobile_contact(page)
            body = SMS_BODIES.get(path.name, SMS_DEFAULT)
            rendered = stamp(stamp(page, "header", header), "footer", footer.format(
                SMS_URL=html.escape(f"sms:{SMS_RECIPIENT}?body={quote(body, safe='')}", quote=True),
                SMS_BODY=html.escape(body, quote=True),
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
