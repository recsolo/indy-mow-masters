#!/usr/bin/env python3
"""Render canonical mowing prices into static HTML and quote-form data.

Run after changing lib/mowing-pricing.json, then check in the generated HTML.
--check verifies the render is current without changing files. No runtime JS
is required to expose the prices or JSON-LD to visitors and search crawlers.
"""
import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RATES = json.loads((ROOT / "lib/mowing-pricing.json").read_text())
YARDS = RATES["yards"]
SMALL, MEDIUM, LARGE = (YARDS[key] for key in ("Small", "Medium", "Large"))
DISCOUNT = RATES["prepay"]["discountPerCut"]
WEEK = RATES["prepay"]["weeklyCuts"]
ALT = RATES["prepay"]["alternateCuts"]
OVER = RATES["overgrowthEstimate"]
CARD = re.compile(r'<article\b(?P<attrs>[^>]*\bdata-yard-rate="(?P<size>Small|Medium|Large)"[^>]*)>(?P<body>.*?)</article>', re.S)
LD = re.compile(r'(?P<tag><script\b[^>]*\btype="application/ld\+json"[^>]*>)(?P<body>.*?)</script>', re.S | re.I)
SINGLE = re.compile(r'^(lawn-mowing-(?:avon|brownsburg|plainfield|speedway|indianapolis)|one-time-lawn-mowing-indianapolis)\.html$')


def usd(n, plus=False):
    return f"${n}" + ("+" if plus else "")


def price(size, schedule):
    row = YARDS[size]
    return usd(row[schedule], row["openEnded"])


def tier_list(schedule, with_yards=False):
    p = [price(k, schedule) for k in ("Small", "Medium", "Large")]
    if with_yards:
        return f"{p[0]} for small lawns, {p[1]} for medium, and {p[2]} for large"
    return f"{p[0]}, {p[1]}, and {p[2]}"


def render_copy(body, page):
    # Only rewrite known mowing-specific language. A bare $40 can correctly
    # mean small weekly prepay, or a completely unrelated leaf add-on.
    amount = r'\$\d+\+?'
    ladder = rf'{amount}, {amount}, and {amount}'
    body = re.sub(rf'(one-time cuts start at )({amount}) for (?:a small lawn|small lawns), {amount} for medium, and {amount} for large',
                  lambda m: m[1] + tier_list("single", True), body, flags=re.I)
    for lead, key in ((r'Weekly pay-per-visit mowing starts at ', "weekly"),
                      (r'Every-other-week mowing starts at ', "alternate")):
        body = re.sub(rf'({lead}){ladder}', lambda m: m[1] + tier_list(key), body, flags=re.I)
    # In the single line forms and metadata, capture only the amount immediately
    # after the explicit service/frequency prefix. Match the tier cases above first.
    for pattern, key in (
        (r'(?:weekly (?:(?:pay-per-visit )?mowing|visits?|service)(?: (?:starts?|starting) at| from)|weekly mowing for [\w ,.-]+ starts? at|weekly from|lawn mowing from|lawn mowing in [\w ,]+ with weekly visits from) ', "weekly"),
        (r'(?:one-time cuts? (?:starts? at|from)|a single cut from|one-time lawn mowing in Indianapolis &amp; the west side from) ', "single"),
    ):
        body = re.sub(rf'({pattern}){amount}(?!\d)', lambda m: m[1] + price("Small", key), body, flags=re.I)
    for label, key in (("Weekly mowing", "weekly"), ("Weekly service", "weekly")):
        body = re.sub(rf'({label}</span><b>from ){amount}', lambda m: m[1] + price("Small", key), body, flags=re.I)
    if page == "lawn-mowing-indianapolis.html":
        body = re.sub(rf'(starting at ){amount}(?=</h1>)',
                      lambda m: m[1] + price("Small", "weekly"), body, flags=re.I)
        body = re.sub(rf'(<title>[^<]*?From ){amount}', lambda m: m[1] + price("Small", "weekly"), body)
        body = re.sub(rf'(property="og:title" content="[^"]*?From ){amount}', lambda m: m[1] + price("Small", "weekly"), body)
    if page == "lawn-mowing-speedway.html":
        body = re.sub(rf'(<h3>){amount} Covers Most of Speedway</h3>',
                      lambda m: m[1] + f"Small-Yard Weekly Mowing From {price('Small', 'weekly')}</h3>", body)
        body = re.sub(rf'(Small-Yard Weekly Mowing From ){amount}',
                      lambda m: m[1] + price("Small", "weekly"), body)
    if page == "leaf-cleanup.html":
        light_leaves = RATES["estimatorAddOns"]["lightLeaves"]["estimate"]
        body = re.sub(rf'(Existing mowing customers can ask about a ){amount}(?= light-leaf add-on)',
                      lambda m: m[1] + usd(light_leaves), body)
    body = body.replace("small-yard flat rate", "small-yard weekly starting rate").replace(
        "at the lowest price on our sheet", "at the lowest standard weekly pay-per-visit price")
    body = re.sub(rf'(save(?:s)? ){amount}(?= per (?:prepaid cut|cut|visit compared))', lambda m: m[1] + usd(DISCOUNT), body, flags=re.I)
    body = re.sub(rf'(or ){amount}(?= on the weekly package)', lambda m: m[1] + usd(DISCOUNT * WEEK), body)
    body = re.sub(rf'(and ){amount}(?= on the every-other-week package)', lambda m: m[1] + usd(DISCOUNT * ALT), body)
    body = re.sub(rf'(Prepay saves ){amount} per cut(?: on scheduled packages)?',
                  lambda m: m[1] + usd(DISCOUNT) + " per cut on scheduled packages", body)
    body = re.sub(rf'([Oo]vergrown grass adds ){amount}', lambda m: m[1] + usd(OVER), body)
    body = re.sub(rf'(\(\+){amount}(?= (?:to )?estimate\))', lambda m: m[1] + usd(OVER), body)
    body = re.sub(rf'(overgrown grass in the quote form to add ){amount}(?= to your estimate)',
                  lambda m: m[1] + usd(OVER), body)
    body = re.sub(r'(data-estimate-add-on=")\d+(")', lambda m: m[1] + str(OVER) + m[2], body)
    overcopy = f"Overgrown grass adds {usd(OVER)} to the online estimate; the final quote depends on the extra work."
    body = re.sub(r'Overgrown lawns are quoted based on the extra work\.', overcopy, body)
    body = re.sub(rf'Overgrown grass adds {amount} to the online estimate; the final quote depends on the extra work\.', overcopy, body)
    body = re.sub(r'(value="Weekly prepay">Weekly prepay · )\d+( cuts)', lambda m: m[1] + str(WEEK) + m[2], body)
    body = re.sub(r'(value="Every other week prepay">Every other week prepay · )\d+( cuts)', lambda m: m[1] + str(ALT) + m[2], body)
    body = re.sub(r'(?:four|\d+) weekly cuts or (?:two|\d+) every-other-week cuts',
                  lambda _: f"{WEEK} weekly cuts or {ALT} every-other-week cuts", body)
    return body


def render_card(match):
    size = match["size"]
    row = YARDS[size]
    attrs = match["attrs"]
    for key, val in {"single": row["single"], "weekly": row["weekly"], "alternate": row["alternate"],
                     "prepay-discount": DISCOUNT, "weekly-cuts": WEEK, "alternate-cuts": ALT}.items():
        new = f'data-{key}="{val}"'
        attrs, count = re.subn(rf'data-{key}="[^"]*"', new, attrs)
        if not count:
            attrs += " " + new
    body = match["body"]
    for label, key in (("One-time cut", "single"), ("Weekly <small>per visit</small>", "weekly"),
                       ("Every other week <small>per visit</small>", "alternate")):
        body, count = re.subn(rf'(<dt>{re.escape(label)}</dt><dd>)\$\d+\+?(</dd>)',
                              lambda m: m[1] + price(size, key) + m[2], body)
        if count != 1:
            raise ValueError(f"Expected one {size} {key} price row, found {count}")
    for label, key, cuts in (("Weekly prepay", "weekly", WEEK), ("Every-other-week prepay", "alternate", ALT)):
        pattern = rf'<dt>{label} <small>\d+ cuts</small></dt><dd>\$\d+\+? <small>\$\d+\+? per cut</small></dd>'
        per_cut = row[key] - DISCOUNT
        dq = row["openEnded"]
        replacement = f"<dt>{label} <small>{cuts} cuts</small></dt><dd>{usd(per_cut*cuts,dq)} <small>{usd(per_cut,dq)} per cut</small></dd>"
        body, count = re.subn(pattern, lambda _: replacement, body)
        if count != 1:
            raise ValueError(f"Expected one {size} {label} row, found {count}")
    return f"<article{attrs}>{body}</article>"


def render_schema(obj, page):
    if isinstance(obj, list):
        for value in obj:
            render_schema(value, page)
    elif isinstance(obj, dict):
        node_type = obj.get("@type")
        if node_type == "Offer":
            key = re.fullmatch(r"(Small|Medium|Large) Yard Weekly Lawn Mowing", obj.get("name", ""))
            if key:
                obj["price"] = f"{YARDS[key[1]]['weekly']:.2f}"
                obj["priceCurrency"] = RATES["currency"]
        if SINGLE.fullmatch(page):
            frequency = "single" if page.startswith("one-time") else "weekly"
            if node_type == "LocalBusiness" and "priceRange" in obj:
                obj["priceRange"] = f"{price('Small', frequency)}–{price('Large', 'single')} per standard cut"
            if node_type == "Service":
                old = obj.get("offers", {})
                if old.get("@type") in {"AggregateOffer", "Offer"}:
                    obj["offers"] = {
                        "@type": "Offer",
                        "priceSpecification": {"@type": "PriceSpecification",
                                               "minPrice": SMALL[frequency],
                                               "priceCurrency": RATES["currency"]},
                        "description": "Starting price per standard cut; final quote depends on the lawn."
                    }
        if node_type == "LocalBusiness" and page == "house-of-the-month.html":
            # The feature page contained a stale service-wide price range and
            # does not itself sell a product or specify a service rate.
            obj.pop("priceRange", None)
        if page == "lawn-care-indianapolis-in.html":
            # The multi-service hub must not present mowing's endpoints as the
            # prices for every service. Its dedicated links give actual rates.
            if node_type == "LocalBusiness":
                obj.pop("priceRange", None)
            if node_type == "Service" and obj.get("offers", {}).get("@type") == "AggregateOffer":
                obj.pop("offers")
        for val in obj.values():
            render_schema(val, page)


def schema_block(match, page):
    raw = match["body"]
    obj = json.loads(raw)
    normalized = json.dumps(obj, ensure_ascii=False, sort_keys=True)
    render_schema(obj, page)
    if normalized == json.dumps(obj, ensure_ascii=False, sort_keys=True):
        return match[0]
    return match["tag"] + "\n" + json.dumps(obj, ensure_ascii=False, indent=2).replace("</", "<\\/") + "\n</script>"


def render(html, page):
    html = render_copy(html, page)
    html, cards = CARD.subn(render_card, html)
    if cards:
        html = re.sub(r'(src="/luxe\.js)(?:\?[^"]*)?(")', r'\1?v=mowing-price-config\2', html)
    if page.startswith("one-time-"):
        for size in YARDS:
            html = re.sub(rf'({size} Yard</span><strong>From )\$\d+\+?', lambda m: m[1] + price(size, "single"), html)
    return LD.sub(lambda m: schema_block(m, page), html)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--root", type=Path, default=ROOT, help="alternate HTML directory for tests")
    args = parser.parse_args()
    changes = []
    for path in sorted(args.root.glob("*.html")):
        original = path.read_text(encoding="utf-8")
        updated = render(original, path.name)
        if updated != original:
            changes.append(path.name)
            if not args.check:
                path.write_text(updated, encoding="utf-8")
    if args.check and changes:
        parser.exit(1, "Mowing pricing is out of date; run python3 scripts/apply-pricing.py:\n" + "\n".join(changes) + "\n")
    print("Pricing HTML checked." if args.check else "Pricing generated: " + (", ".join(changes) if changes else "already current"))


if __name__ == "__main__":
    main()
