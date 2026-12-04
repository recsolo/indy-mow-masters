#!/usr/bin/env python3
"""Normalize canonical URLs in the HTML checked into the static site.

The Vercel rewrites define which pages have an extensionless URL; the account,
Square checkout, assistant and site-verification routes keep their real paths.
Run from any working directory; --check verifies without changing files.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ORIGIN = "https://www.indymowmasters.com"
ROOT = Path(__file__).resolve().parents[1]
HOST = re.compile(r"https?://(?:www\.)?indymowmasters\.com(?=[/:?#\"'\s<>,]|$)", re.I)
TAG = r"<(?:link|meta)\b(?:[^\x22\x27>]|\x22[^\x22]*\x22|\x27[^\x27]*\x27)*>"

def attr(name: str) -> re.Pattern[str]:
    return re.compile(r"(\s"+re.escape(name)+r"\s*=\s*)([\x22\x27])(.*?)\2", re.I|re.S)

def get(tag: str, name: str) -> str:
    found=attr(name).search(tag)
    return found[3] if found else ""

def replace(tag: str, name: str, value: str) -> str:
    rewritten, count=attr(name).subn(lambda m: m[1]+m[2]+value+m[2],tag,count=1)
    if count != 1:
        raise ValueError(f"Missing {name} attribute: {tag}")
    return rewritten

def tag_match(tag: str, category: str) -> bool:
    if category=="canonical":
        return tag[:5].lower()=="<link" and "canonical" in get(tag,"rel").lower().split()
    return tag[:5].lower()=="<meta" and get(tag,"property").lower()=="og:url"

def transform(html: str, url: str, aliases: dict[str, str]) -> str:
    # Company URLs in schema, OG images and links all stay on the HTTPS www host.
    # Entity fragments such as /#business stay stable; only known page aliases are cleaned.
    html=HOST.sub(ORIGIN, html)
    html=re.sub(re.escape(ORIGIN)+r"(?=[\x22\x27\s<>,]|$)",ORIGIN+"/",html)
    for old,new in aliases.items():
        html=re.sub(re.escape(ORIGIN+old)+r'(?=[?#"\x27<\s]|$)',ORIGIN+new,html)
    missing=[]
    for category,key,template in (
        ("canonical","href",'<link rel="canonical" href="{url}" />'),
        ("og:url","content",'<meta property="og:url" content="{url}" />'),
    ):
        count=0
        def rewrite(m: re.Match[str]) -> str:
            nonlocal count
            tag=m[0]
            if tag_match(tag,category):
                count+=1
                # A malformed duplicate tag should not emit a second canonical signal.
                return replace(tag,key,url) if count==1 else ""
            return tag
        html=re.sub(TAG,rewrite,html,flags=re.I)
        if count==0: missing.append(template.format(url=url))
    if missing:
        # Some functional pages intentionally omit explicit head tags as valid HTML.
        end=re.search(r"</head\s*>",html,re.I) or re.search(r"<body\b",html,re.I)
        if not end: raise ValueError(f"Missing head/body boundary for {url}")
        html=html[:end.start()]+"\n".join(missing)+"\n"+html[end.start():]
    return html

def main() -> int:
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check",action="store_true")
    args=parser.parse_args()
    config=json.loads((ROOT/"vercel.json").read_text())
    aliases={r["destination"]:r["source"] for r in config["rewrites"]
             if r["destination"]==r["source"]+".html"}
    aliases["/index.html"]="/"
    robots=(ROOT/"robots.txt").read_text(encoding="utf-8")
    if re.findall(r"^Sitemap:\s*(\S+)",robots,re.M|re.I)!=[ORIGIN+"/sitemap.xml"]:
        raise ValueError("robots.txt must point to the canonical HTTPS sitemap")

    sitemap=ET.parse(ROOT/"sitemap.xml")
    locations=[n.text for n in sitemap.findall(".//{http://www.sitemaps.org/schemas/sitemap/0.9}loc")]
    if len(locations)!=len(set(locations)):
        raise ValueError("sitemap.xml contains a duplicate URL")
    if not locations or any(not location or not location.startswith(ORIGIN+"/") for location in locations):
        raise ValueError("sitemap.xml has a missing or noncanonical host")
    canonical_paths=set(aliases.values())
    for location in locations:
        if location[len(ORIGIN):] not in canonical_paths:
            raise ValueError(f"Unexpected sitemap URL: {location}")

    dirty=[]
    for path in sorted(ROOT.glob("*.html")):
        html=path.read_text(encoding="utf-8")
        if not re.search(r"<(?:html\b|!doctype\s+html)",html,re.I):
            # e.g. Google's exact static verification file is not an HTML page.
            continue
        route=aliases.get("/"+path.name,"/"+path.name)
        updated=transform(html,ORIGIN+route,aliases)
        # Fail fast on invalid embedded JSON, rather than silently emitting broken SEO.
        for ld in re.finditer(r"<script\b[^>]*\btype\s*=\s*[\"\x27]application/ld\+json[\"\x27][^>]*>([\s\S]*?)</script\s*>",updated,re.I):
            try: json.loads(ld[1])
            except json.JSONDecodeError as exc:
                raise ValueError(f"{path.name}: invalid JSON-LD: {exc}") from exc
        if updated!=html:
            dirty.append(path.name)
            if not args.check: path.write_text(updated,encoding="utf-8")
    print(f"Canonical and OG URLs: {len(dirty)} {'need changes' if args.check else 'updated'}"
          + (f" ({', '.join(dirty)})" if dirty else ""))
    return int(bool(dirty and args.check))

if __name__=="__main__":
    sys.exit(main())
