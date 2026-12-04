#!/usr/bin/env python3
"""Regression checks for the static business and service JSON-LD generator."""
from __future__ import annotations

import json
import runpy
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MOD = runpy.run_path(str(ROOT / "scripts/apply-business-schema.py"))
CONFIG = json.loads((ROOT / "data/business-schema.json").read_text(encoding="utf-8"))
BLOCK = MOD["BLOCK"]
TRANSFORM = MOD["transform"]
NODES = MOD["nodes"]

class SchemaTests(unittest.TestCase):
    def test_fixes_identity_and_leaves_scoped_entities_and_markup(self) -> None:
        page = CONFIG["url"] + "service-sample"
        offer = {"@type": "Offer", "price": "50.00", "priceCurrency": "USD"}
        faq = {"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": "Example?"}]}
        crumbs = {"@type": "BreadcrumbList", "itemListElement": [{"position": 1, "item": page}]}
        area = {"@type": "City", "name": "Speedway"}
        doc = {
            "@context": "https://schema.org",
            "@graph": [
                {
                    "@type": "LocalBusiness",
                    "name": CONFIG["name"],
                    "areaServed": area,
                    "address": {"streetAddress": "old address"},
                    "priceRange": "$45",
                    "hasOfferCatalog": {"@type": "OfferCatalog", "itemListElement": [offer]},
                },
                {"@type": "Service", "provider": {"@type": "LocalBusiness", "name": CONFIG["name"]},
                 "areaServed": area, "offers": [offer]},
                crumbs, faq,
            ],
        }
        html = (
            f'<link href="{page}" rel="canonical" />\r\n'
            f'<script type="application/ld+json">{json.dumps(doc)}</script>\r\n'
            '<p>Page content lives outside of the generated region.</p>\n'
        )
        actual = TRANSFORM(html, CONFIG)
        self.assertEqual(actual, TRANSFORM(actual, CONFIG))
        self.assertEqual(BLOCK.sub("", html), BLOCK.sub("", actual))
        new = json.loads(BLOCK.search(actual)["body"])["@graph"]
        self.assertEqual({k: new[0][k] for k in CONFIG}, CONFIG)
        self.assertNotIn("priceRange", new[0])
        self.assertEqual(new[0]["hasOfferCatalog"], doc["@graph"][0]["hasOfferCatalog"])
        self.assertEqual(new[1]["@id"], page + "#service")
        self.assertEqual(new[1]["url"], page)
        self.assertEqual(new[1]["provider"], {"@id": CONFIG["@id"]})
        self.assertEqual(new[1]["areaServed"], area)
        self.assertEqual(new[1]["offers"], [offer])
        self.assertEqual(new[2:], [crumbs, faq])

    def test_ignores_other_providers_and_canonicals(self) -> None:
        source = ('<script type="application/ld+json">'
                  '{"@type":"Service","provider":{"name":"Different company"}}'
                  '</script>')
        self.assertEqual(TRANSFORM(source, CONFIG), source)

    def test_generated_repository_config(self) -> None:
        business_count = 0
        for page in ROOT.glob("*.html"):
            html = page.read_bytes().decode("utf-8")
            with self.subTest(page=page.name):
                self.assertEqual(TRANSFORM(html, CONFIG), html)
                for m in BLOCK.finditer(html):
                    for node in NODES(json.loads(m["body"])):
                        if node.get("@type") == "LocalBusiness" and node.get("name") == CONFIG["name"]:
                            business_count += 1
                            self.assertEqual({k:node[k] for k in CONFIG}, CONFIG)
                            self.assertTrue({"review", "aggregateRating", "priceRange", "geo"}.isdisjoint(node))
        self.assertGreater(business_count, 19)

if __name__ == "__main__":
    unittest.main()
