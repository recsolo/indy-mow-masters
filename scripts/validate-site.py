#!/usr/bin/env python3
"""Validate the checked-in site as static HTML plus Vercel routes (no dependencies)."""
import argparse
from collections import Counter
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
from urllib.parse import unquote, urljoin, urlsplit
import xml.etree.ElementTree as ET

BASE = "https://www.indymowmasters.com"
APEX = "indymowmasters.com"
HOSTS = {APEX, f"www.{APEX}"}
PRIVATE = {"account.html", "owner-square.html", "talk-to-rook.html",
           "goldknock-coming-soon.html", "thank-you.html"}
# GoldKnock, confirmation, authenticated and microphone pages have separate UIs.
CHROME_EXEMPT = PRIVATE - {"thank-you.html"}
ASSET_ATTRS = {"href", "src", "action", "poster", "xlink:href"}
HUB = "lawn-care-indianapolis-in.html"
MOWING = "lawn-mowing-indianapolis.html"
HUB_SERVICES = {
    "/lawn-mowing-indianapolis", "/gutter-cleaning", "/mulch-installation-indianapolis",
    "/leaf-cleanup", "/drainage-cleanup-indianapolis", "/spring-cleanup",
}
FORM_PAGES = {
    "index.html", MOWING, "leaf-cleanup.html", "gutter-cleaning.html",
    "yard-cleanup-indianapolis.html", "weed-pulling-indianapolis.html",
    "mulch-installation-indianapolis.html", "drainage-cleanup-indianapolis.html",
    "spring-cleanup.html", "house-of-the-month.html", "subcontractors-2027.html",
}
ESTIMATOR_PAGES = {"index.html", MOWING, HUB, "one-time-lawn-mowing-indianapolis.html",
                   "lawn-mowing-speedway.html"}
ESTIMATOR_FIELDS = {"name", "phone", "address", "preferred_timing", "yard_note", "_gotcha",
                    "yard_size", "mowing_schedule", "overgrown_grass", "gutter_bundle_quote",
                    "light_leaf_cleanup", "estimated_total", "estimate_summary"}
CSP_POLICY = "content-security-policy"


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__(convert_charrefs=True)
        self.path = path
        self.ids = []
        self.title = []
        self.h1 = []
        self.metadata = {}
        self.canonicals = []
        self.refs = []
        self.forms = []
        self.jsonlds = []
        self.text = []
        self.errors = []
        self.nav = []
        self.footer = []
        self.capture = None
        self.captures = []
        self.form = None
        self.head_closed = False
        self.in_body = False
        self.in_main_nav = False
        self.in_footer = False
        self.feed(path.read_text(encoding="utf-8"))
        self.close()

    def handle_starttag(self, tag, pairs):
        if len(pairs) != len(dict(pairs)):
            self.errors.append((self.getpos()[0], f"duplicate <{tag}> attributes"))
        attrs = dict((k, v or "") for k, v in pairs)
        if tag == "body":
            self.in_body = True
            self.head_closed = True
        elif tag == "footer":
            self.in_footer = True
        elif tag == "nav" and attrs.get("id") == "lx-nav":
            self.in_main_nav = True
        if "id" in attrs:
            self.ids.append(attrs["id"])
        elif tag == "a" and "name" in attrs:
            self.ids.append(attrs["name"])
        if tag == "link" and "canonical" in attrs.get("rel", "").casefold().split():
            self.canonicals.append(attrs.get("href"))
            if self.head_closed:
                self.errors.append((self.getpos()[0], "canonical link is outside <head>"))
        if tag == "meta":
            key = attrs.get("name", attrs.get("property", "")).casefold()
            self.metadata.setdefault(key, []).append(attrs.get("content", ""))
            if key in {"og:image", "twitter:image"} and attrs.get("content"):
                self.refs.append((self.getpos()[0], tag, "content", attrs["content"]))
        if tag in {"title", "h1", "script"}:
            self.capture = tag
            self.captures = []
            self.script = attrs if tag == "script" else {}
        if tag == "form":
            self.form = (attrs, set())
            self.forms.append(self.form)
        if self.form and tag in {"input", "select", "textarea", "button"} and attrs.get("name"):
            self.form[1].add(attrs["name"])
        for k, v in attrs.items():
            if v and k in ASSET_ATTRS:
                self.refs.append((self.getpos()[0], tag, k, v))
            if k == "srcset":
                for img in v.split(","):
                    # Data URLs are not used in the site's srcset lists.
                    if img.split():
                        self.refs.append((self.getpos()[0], tag, k, img.split()[0]))
            if k == "style" and self.path.name not in {"account.html", "talk-to-rook.html"}:
                self.errors.append((self.getpos()[0], "inline style conflicts with the site CSP"))
            elif k.startswith("on") and len(k) > 2:
                self.errors.append((self.getpos()[0], "inline event handler conflicts with the site CSP"))
        if tag == "style" and self.path.name not in {"account.html", "talk-to-rook.html"}:
            self.errors.append((self.getpos()[0], "<style> block conflicts with the site CSP"))
        if tag == "a" and "href" in attrs:
            if self.in_main_nav:
                self.nav.append(attrs["href"])
            if self.in_footer:
                self.footer.append(attrs["href"])

    def handle_endtag(self, tag):
        if tag == "head":
            self.head_closed = True
        elif tag == "body":
            self.in_body = False
        elif tag == "footer":
            self.in_footer = False
        elif tag == "nav":
            self.in_main_nav = False
        elif tag == "form":
            self.form = None
        if self.capture != tag:
            return
        value = "".join(self.captures).strip()
        if tag == "title":
            self.title.append(value)
        elif tag == "h1":
            self.h1.append(value)
        elif self.script.get("type") == "application/ld+json":
            try:
                self.jsonlds.append(json.loads(value))
            except ValueError as exc:
                self.errors.append((self.getpos()[0], f"invalid JSON-LD ({exc})"))
        elif value and not self.script.get("src") and self.script.get("type", "").lower() not in {"application/json"}:
            self.errors.append((self.getpos()[0], "inline executable script conflicts with the site CSP"))
        self.capture = None

    def handle_data(self, data):
        if self.capture:
            self.captures.append(data)
        if self.in_body and self.capture != "script":
            self.text.append(data)

    @property
    def noindex(self):
        return any(re.search(r"\bnoindex\b", x, re.I)
                   for x in self.metadata.get("robots", []) + self.metadata.get("googlebot", []))

    @property
    def visible(self):
        return " ".join(" ".join(self.text).split())


def address(filename, cfg):
    if filename == "index.html":
        return "/"
    matches = [r["source"] for r in cfg.get("rewrites", [])
               if r.get("destination") == "/" + filename and ":" not in r["source"]]
    return matches[0] if matches else "/" + filename


def path_match(source, path):
    """Handle this repo's literal routes and documented Vercel path parameters."""
    pieces = re.split(r"(:[A-Za-z_]+(?:\([^()]+\)\??|\*)?)", source)
    bits = []
    for i, piece in enumerate(pieces):
        if i % 2 == 0:
            bits.append(re.escape(piece))
        else:
            key, expression = re.fullmatch(r":([A-Za-z_]+)(.*)", piece).groups()
            if expression == "*":
                if bits and bits[-1].endswith("/"):
                    bits[-1] = bits[-1][:-1]
                    bits.append(f"(?:/(?P<{key}>.*))?")
                else:
                    bits.append(f"(?P<{key}>.*)")
            else:
                optional = expression.endswith("?")
                if optional:
                    expression = expression[:-1]
                bits.append(f"(?P<{key}>{expression[1:-1] if expression else '[^/]+'})"
                            + ("?" if optional else ""))
    return re.fullmatch("".join(bits), path)


def substitute(destination, match):
    return re.sub(r":([A-Za-z_]+)\*?", lambda m: match.groupdict().get(m.group(1)) or "", destination)


def resolve(root, cfg, path):
    """Resolve same-host routes the way the project's explicit config serves them."""
    for _ in range(8):
        for r in cfg.get("redirects", []):
            if r.get("has") or r.get("missing"):
                continue
            match = path_match(r.get("source", ""), path)
            if match:
                new = urlsplit(substitute(r["destination"], match))
                if new.hostname and new.hostname not in HOSTS:
                    return None
                path = new.path
                break
        else:
            break
    else:
        raise ValueError(f"redirect loop at {path}")
    for r in cfg.get("rewrites", []):
        if r.get("has") or r.get("missing"):
            continue
        if match := path_match(r.get("source", ""), path):
            path = urlsplit(substitute(r["destination"], match)).path
            break
    target = root / (path.lstrip("/") or "index.html")
    if path.startswith("/api/") and not target.suffix:
        target = target.with_suffix(".js")
    return target


def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for child in value.values():
            yield from strings(child)
    elif isinstance(value, list):
        for child in value:
            yield from strings(child)


def check_site(root):
    failures = []
    failures_add = failures.append
    cfg = json.loads((root / "vercel.json").read_text(encoding="utf-8"))
    pages = {p.name: Page(p) for p in sorted(root.glob("*.html"))}
    marketing = {f: p for f, p in pages.items() if not f.startswith("google") and f not in PRIVATE}
    def require(ok, msg):
        if not ok:
            failures_add(msg)

    host_rules = [
        r for r in cfg.get("redirects", [])
        if any(h.get("type") == "host" and re.fullmatch(h.get("value", ""), APEX)
               and not any(re.fullmatch(h.get("value", ""), alt) for alt in
                           ("www." + APEX, "preview.vercel.app", "x" + APEX, APEX + ".net"))
               for h in r.get("has", []))
    ]
    require(bool(host_rules), "vercel.json: expected an apex-host redirect")
    require(all(r.get("statusCode") == 301 for r in host_rules),
            "vercel.json: apex redirect is not HTTP 301")
    for path in ("/", "/lawn-mowing-indianapolis", "/account.html", "/api/account"):
        dst = None
        for rule in host_rules:
            if match := path_match(rule.get("source", ""), path):
                dst = substitute(rule.get("destination", ""), match)
                break
        require(dst == BASE + path, f"vercel.json: apex redirect does not preserve {path}")
    require(all(p not in {r.get("source") for r in cfg.get("redirects", []) if not r.get("has")}
                for p in ("/account.html", "/owner-square.html", "/talk-to-rook.html")),
            "vercel.json: a functional HTML route was redirected")
    route_headers = {r["source"]: {h["key"].lower(): h["value"] for h in r["headers"]}
                     for r in cfg.get("headers", [])}
    account_csp = route_headers.get("/account.html", {}).get(CSP_POLICY, "")
    rook_csp = route_headers.get("/talk-to-rook.html", {}).get(CSP_POLICY, "")
    rook_permissions = route_headers.get("/talk-to-rook.html", {}).get("permissions-policy", "")
    require("https://web.squarecdn.com" in account_csp and "script-src-attr 'none'" in account_csp,
            "vercel.json: missing Account / Square security exception")
    require("https://*.elevenlabs.io" in rook_csp and "microphone=(self)" in rook_permissions,
            "vercel.json: Talk to Rook CSP / microphone exception missing")

    sitemap = ET.parse(root / "sitemap.xml")
    locations = [node.text for node in sitemap.findall(".//{*}loc")]
    required_locations = {BASE + address(f, cfg) for f in marketing}
    require(len(set(locations)) == len(locations), "sitemap.xml: duplicate URLs")
    require(set(locations) == required_locations,
            "sitemap.xml differs from indexable URLs: missing "
            f"{sorted(required_locations - set(locations))}; other "
            f"{sorted(set(locations) - required_locations, key=str)}")
    robots = (root / "robots.txt").read_text(encoding="utf-8")
    require(re.findall(r"^Sitemap:\s*(\S+)", robots, flags=re.M | re.I) == [BASE + "/sitemap.xml"],
            "robots.txt: expected one HTTPS www sitemap reference")

    for path, p in pages.items():
        for n, message in p.errors:
            failures_add(f"{path}:{n}: {message}")
        if path.startswith("google"):
            continue
        require(all(count == 1 for count in Counter(p.ids).values()),
                f"{path}: duplicate element IDs {sorted(x for x, n in Counter(p.ids).items() if n > 1)}")
        require(len(p.title) == 1 and bool(p.title[0]), f"{path}: missing or duplicate title")
        # Account's separate signed-out and signed-in states each own one heading.
        require((path == "account.html" and len(p.h1) == 2 or len(p.h1) == 1)
                and all(p.h1), f"{path}: missing or duplicate H1")
        require(p.noindex == (path in PRIVATE), f"{path}: unexpected robots/noindex")
        for key in ("description", "og:url", "robots", "og:title", "og:description"):
            require(len(p.metadata.get(key, [])) <= 1, f"{path}: duplicate meta {key}")
        here = BASE + address(path, cfg)
        if path in marketing:
            extension = "/" + path
            redirects = [r for r in cfg.get("redirects", []) if not r.get("has") and not r.get("missing")]
            rule = next(((r, m) for r in redirects
                         if (m := path_match(r.get("source", ""), extension))), None)
            require(rule is not None and (rule[0].get("statusCode") in {301, 308} or
                                          rule[0].get("permanent") is True) and
                    urljoin(BASE, substitute(rule[0]["destination"], rule[1])) == here,
                    f"{path}: missing permanent redirect from {extension} to its canonical route")
            require(p.canonicals == [here], f"{path}: expected self-canonical {here}; got {p.canonicals}")
            require(p.metadata.get("og:url") == [here], f"{path}: og:url doesn't match canonical")
            require(bool(p.metadata.get("description", [""])[0]), f"{path}: missing description")
        else:
            require(p.canonicals == [here], f"{path}: invalid noindex canonical")
            require(p.metadata.get("og:url") == [here], f"{path}: invalid noindex og:url")
        for obj in p.jsonlds:
            for value in strings(obj):
                for link in re.findall(r"https?://(?:www\.)?indymowmasters\.com[^\s\"<>]*", value, re.I):
                    link = link.rstrip(".,;)")
                    require(link == BASE or link.startswith(BASE + "/"), f"{path}: noncanonical JSON-LD URL {link}")
                    url = urlsplit(link)
                    try:
                        target = resolve(root, cfg, url.path or "/")
                    except ValueError as exc:
                        failures_add(f"{path}: {exc}")
                        continue
                    require(target is not None and target.is_file(), f"{path}: missing JSON-LD target {link}")
                    if target and target.name in marketing:
                        require(url.path == address(target.name, cfg) or (target.name == "index.html" and not url.path),
                                f"{path}: noncanonical JSON-LD route {link}")
        for n, tag, attr, value in p.refs:
            try:
                dest = urlsplit(urljoin(here, value))
                if dest.scheme not in {"https", "http"} or dest.hostname not in HOSTS:
                    continue
                target = resolve(root, cfg, unquote(dest.path))
            except ValueError as exc:
                failures_add(f"{path}:{n}: {exc}")
                continue
            if target is None:
                continue
            if not target.is_file():
                failures_add(f"{path}:{n}: missing local {tag} {attr} target {value}")
                continue
            target_page = pages.get(target.name) if target.parent == root else None
            if target_page and dest.fragment and not dest.fragment.startswith(":~:"):
                require(unquote(dest.fragment) in target_page.ids,
                        f"{path}:{n}: missing anchor {value}")
        if path in FORM_PAGES:
            forms = [(attrs, fields) for attrs, fields in p.forms
                     if "data-service-quote-form" in attrs and "data-estimator-form" not in attrs]
            require(bool(forms), f"{path}: missing quote/sign-up form")
            for attrs, fields in forms:
                require(attrs.get("method", "").upper() == "POST" and
                        attrs.get("action", "").startswith("https://formspree.io/f/"),
                        f"{path}: quote form no longer posts to Formspree")
                contact = "contact_name" if path == "subcontractors-2027.html" else "name"
                require({contact, "email", "phone", "_gotcha"} <= fields,
                        f"{path}: required quote/sign-up fields missing")
        estimates = [(attrs, fields) for attrs, fields in p.forms if "data-estimator-form" in attrs]
        require(len(estimates) == int(path in ESTIMATOR_PAGES), f"{path}: unexpected count of estimator forms")
        for attrs, fields in estimates:
            require("data-service-quote-form" in attrs and "instant-quote" in p.ids
                    and attrs.get("method", "").upper() == "POST"
                    and attrs.get("action") == next((a["action"] for a, _ in pages["index.html"].forms
                        if "data-service-quote-form" in a and "data-estimator-form" not in a), None),
                    f"{path}: estimator does not share the site's quote handler and endpoint")
            require(ESTIMATOR_FIELDS <= fields, f"{path}: required estimator fields missing")
    # Node does the syntax check separately. Check relative static imports and
    # require() paths here as client imports are not covered by the API tests.
    script_paths = [*root.glob("*.js")]
    for directory in ("api", "lib", "scripts"):
        script_paths.extend(p for p in (root / directory).rglob("*") if p.suffix in {".js", ".mjs", ".cjs"})
    import_pattern = re.compile(
        r"""(?:\brequire\s*\(\s*|\bimport\s*\(?\s*|\bfrom\s+)(['"])(\.{1,2}/[^'\"]+)\1"""
    )
    for path in script_paths:
        source = path.read_text(encoding="utf-8")
        for match in import_pattern.finditer(source):
            target = path.parent / match.group(2)
            candidates = [target] if target.suffix else [
                target, *(target.with_suffix(ext) for ext in (".js", ".mjs", ".cjs", ".json")),
                *(target / name for name in ("index.js", "index.mjs", "index.cjs", "index.json")),
            ]
            require(any(candidate.is_file() for candidate in candidates),
                    f"{path.relative_to(root)}: unresolved import {match.group(2)}")
    for source in root.glob("*.css"):
        for match in re.finditer(r"""url\(\s*['"]?((?:/|\./|\.\./)[^'"\s)]+)""",
                                 source.read_text(encoding="utf-8")):
            route = urlsplit(urljoin(BASE + "/" + source.name, match.group(1)))
            if route.hostname in HOSTS:
                dest = resolve(root, cfg, route.path)
                require(dest is not None and dest.is_file(),
                        f"{source.name}: missing CSS asset {match.group(1)}")
    nav = marketing["index.html"].nav
    footer = marketing["index.html"].footer
    require("/account.html" in nav, "index.html: shared header lacks Client sign in")
    require({f"/lawn-mowing-{city}" for city in ("avon", "plainfield", "brownsburg", "speedway")} <= set(footer),
            "index.html: shared footer omits West Side service areas")
    for name, page in pages.items():
        if name.startswith("google") or name in CHROME_EXEMPT:
            continue
        require(page.nav == nav and bool(nav), f"{name}: inconsistent header navigation")
        require(page.footer == footer and bool(footer), f"{name}: inconsistent footer links")

    hub, mowing = pages[HUB], pages[MOWING]
    require(hub.title != mowing.title and hub.h1 != mowing.h1 and
            hub.metadata.get("description") != mowing.metadata.get("description"),
            "Indianapolis hub and mowing page share search-intent metadata")
    require("lawn care" in " ".join(hub.h1).lower() and "mowing" in " ".join(mowing.h1).lower(),
            "Indianapolis hub/mowing titles no longer reflect their search intents")
    # Ignore shared header/footer for the hubs' cross-link test.
    hub_body = re.sub(r"<!-- lx:(?:header|footer) -->.*?<!-- /lx:(?:header|footer) -->", "",
                      hub.path.read_text(encoding="utf-8"), flags=re.S)
    require(all(re.search(r"href=['\"]" + re.escape(service) + r"(?:[#?][^'\"]*)?['\"]", hub_body)
                for service in HUB_SERVICES),
            f"{HUB}: missing service cross-links in main content")
    reviews = pages["reviews.html"]
    require(not re.search(r"review request text you can share|copy this into a text|if we earned a strong review",
                          reviews.visible, re.I),
            "reviews.html: internal or review-gating copy still visible")
    require(bool(re.search(r"honest (?:review|feedback)|share your experience", reviews.visible, re.I)) and
            any(value.startswith("https://g.page/") for _, _, _, value in reviews.refs) and
            {x.split(":")[0] for _, _, _, x in reviews.refs if "3175142861" in x} >= {"tel", "sms"},
            "reviews.html: expected neutral Google request and support by phone/text")
    gutters = pages["gutter-cleaning.html"]
    require(not re.search(r"fall special: october|late-fall booking open", gutters.visible, re.I),
            "gutter-cleaning.html: expired banner retained")
    require(any(link == "/spring-cleanup#contact" for _, _, _, link in gutters.refs),
            "gutter-cleaning.html: spring signup CTA must reach the signup form")
    return failures, len(pages), len(locations)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent)
    args = parser.parse_args()
    try:
        failures, pages, locations = check_site(args.root.resolve())
    except (OSError, ValueError, ET.ParseError, KeyError, re.error) as exc:
        print(f"Validation aborted: {exc}", file=sys.stderr)
        return 1
    if failures:
        print("\n".join(failures), file=sys.stderr)
        print(f"\n{len(failures)} validation issue(s).", file=sys.stderr)
        return 1
    print(f"Static site validation passed: {pages} HTML files and {locations} indexable sitemap URLs.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
