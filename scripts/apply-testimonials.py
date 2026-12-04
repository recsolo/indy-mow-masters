#!/usr/bin/env python3
"""Generate crawlable service testimonials from data/reviews.json.

Only tag a review with a service stated in the source. The homepage points
to the public Google profile while services retain verified service quotes.
General feedback is not passed off as work for a specific service or city. To add a review, append its verified quote to the JSON using
the service tag named in the relevant HTML TODO, then rerun this script.
"""
import argparse
import html
import json
from pathlib import Path
import re
import sys


START = "<!-- reviews:begin -->"
END = "<!-- reviews:end -->"
BLOCK = re.compile(re.escape(START) + r".*?" + re.escape(END), re.S)
SECTION = re.compile(r"<section\b[^>]*>.*?</section>", re.I | re.S)
PROJECT = Path(__file__).resolve().parent.parent

PAGES = {
    "index.html": ("homepage", "What Customers Say About Indy Mow Masters"),
    "lawn-care-indianapolis-in.html": ("general", "What Customers Say About Indy Mow Masters"),
    "lawn-mowing-indianapolis.html": ("mowing", "Lawn Mowing Reviews"),
    "one-time-lawn-mowing-indianapolis.html": ("mowing", "Lawn Mowing Reviews"),
    "overgrown-lawn-mowing-indianapolis.html": ("mowing", "Lawn Mowing Reviews"),
    "lawn-mowing-avon.html": ("mowing", "Lawn Mowing Reviews"),
    "lawn-mowing-brownsburg.html": ("mowing", "Lawn Mowing Reviews"),
    "lawn-mowing-plainfield.html": ("mowing", "Lawn Mowing Reviews"),
    "lawn-mowing-speedway.html": ("mowing", "Lawn Mowing Reviews"),
    "gutter-cleaning.html": ("gutters", "Gutter Cleaning Reviews"),
    "drainage-cleanup-indianapolis.html": ("drainage", "Drainage Cleanup Reviews"),
    "yard-cleanup-indianapolis.html": ("cleanup", "Yard Cleanup Reviews"),
    "spring-cleanup.html": ("spring-cleanup", "Spring Cleanup Reviews"),
    "leaf-cleanup.html": ("leaf-cleanup", "Leaf Cleanup Reviews"),
    "mulch-installation-indianapolis.html": ("mulching", "Mulching Reviews"),
    "weed-pulling-indianapolis.html": ("weeding", "Weed Pulling Reviews"),
}


def esc(s):
    return html.escape(s, quote=True)


def card(review, services):
    rating = review["rating"]
    stars = "★" * rating + "☆" * (5 - rating)
    attribution = f'{review["source"]} · {services[review["service"]]}'
    return (
        '      <figure class="lx-card lx-review">\n'
        f'        <div class="lx-review__stars" aria-label="{rating} out of 5 stars">{stars}</div>\n'
        f'        <blockquote>“{esc(review["quote"])}”</blockquote>\n'
        f'        <figcaption><span class="lx-review__avi" aria-hidden="true">{esc(review["initials"])}</span>'
        f'<span>{esc(review["author"])}<small>{esc(attribution)}</small></span></figcaption>\n'
        '      </figure>'
    )


def render(topic, heading, source):
    reviews, services = source["reviews"], source["services"]
    if topic == "homepage":
        return "\n".join((
            START,
            '<section id="reviews" class="lx-sec lx-sec--ivory lx-sec--tight" aria-labelledby="reviews-heading">',
            '  <div class="lx-wrap">',
            '    <div class="lx-head">',
            '      <div class="lx-eyebrow">Customer Feedback</div>',
            '      <h2 id="reviews-heading">Read Indy Mow Masters Reviews on Google</h2>',
            '      <p>See the latest customer reviews and our current rating directly on Google Maps.</p>',
            '    </div>',
            '    <h3 data-google-feed-heading hidden>Recent 5-star Google reviews</h3>',
            '    <div class="lx-grid lx-grid--3" data-google-review-feed hidden></div>',
            '    <div class="lx-actions lx-actions--top">',
            f'      <a href="{esc(source["googleProfile"])}" class="lx-btn lx-btn--gold">See All Google Reviews</a>',
            f'      <a href="{esc(source["feedbackPath"])}" class="lx-btn lx-btn--dark">Leave Feedback or Get Support</a>',
            '    </div>',
            '  </div>',
            '</section>',
            END,
        ))
    selected = [r for r in reviews if r["service"] == topic][:1 if topic == "general" else 3]
    # The feedback route links to the established Google Business Profile and
    # provides direct support to all customers, regardless of their rating.
    if not selected and topic != "general":
        heading = f"{services[topic]} feedback"
    link = esc(source["feedbackPath"])
    todo_tag = topic
    section_id = "service-reviews"
    lines = [
        START,
        f'<section id="{section_id}" class="lx-sec lx-sec--ivory lx-sec--tight" aria-labelledby="{section_id}-heading">',
        '  <div class="lx-wrap">',
        '    <div class="lx-head">',
        '      <div class="lx-eyebrow">Customer Feedback</div>',
        f'      <h2 id="{section_id}-heading">{esc(heading)}</h2>',
        '    </div>',
        f'    <!-- TODO (reviews:{todo_tag}): Add verified {esc(services[todo_tag])} quotes to data/reviews.json. -->',
    ]
    if selected:
        layout = f"lx-grid lx-grid--{min(4, len(selected) + (len(selected) == 1))}"
        lines += [f'    <div class="{layout}">', *(card(r, services) for r in selected), '    </div>']
    else:
        lines.append('    <p>Visit our feedback page to share your experience on Google or contact us directly.</p>')
    lines += [
        '    <div class="lx-actions lx-actions--top">',
        f'      <a href="{link}" class="lx-btn lx-btn--dark">Reviews &amp; Feedback</a>',
        '    </div>',
        '  </div>',
        '</section>',
        END,
    ]
    return "\n".join(lines)


def apply_section(document, block, names):
    matches = list(BLOCK.finditer(document))
    if len(matches) > 1 or (not matches and (START in document or END in document)):
        raise ValueError("malformed generated review markers")
    if matches:
        return BLOCK.sub(lambda _: block, document)
    # Replace legacy, hand-copied testimonial sections only. Leave FAQs,
    # service ratings and any client feedback controls alone.
    candidates = [
        m for m in SECTION.finditer(document)
        if any(name in m.group() for name in names)
        and re.search(r"Google Review|lx-review|Homeowners Are Saying", m.group(), re.I)
    ]
    if len(candidates) > 1:
        raise ValueError("multiple legacy testimonial blocks; mark the insertion point explicitly")
    if candidates:
        m = candidates[0]
        return document[:m.start()] + block + document[m.end():]
    for anchor in ("</main>", "<!-- lx:footer -->", "<footer"):
        i = document.find(anchor)
        if i >= 0:
            return document[:i] + "\n" + block + "\n\n" + document[i:]
    raise ValueError("could not locate the review insertion point")


def run():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--root", type=Path, default=PROJECT, help="alternate site root for fixtures/builds")
    cli.add_argument("--check", action="store_true", help="fail if existing generated HTML is stale")
    args = cli.parse_args()
    root = args.root.resolve()
    source = json.loads((root / "data/reviews.json").read_text(encoding="utf-8"))
    if source["feedbackPath"] != "/reviews":
        raise ValueError("the feedback path must use the existing canonical /reviews route")
    for r in source["reviews"]:
        if r["service"] not in source["services"] or type(r["rating"]) is not int or not 1 <= r["rating"] <= 5:
            raise ValueError(f'{r["author"]}: invalid review rating or service tag')
        if not all(isinstance(r[k], str) and r[k].strip() for k in ("author", "initials", "source", "quote")):
            raise ValueError("review content must be nonempty text")
    names = {r["author"] for r in source["reviews"]}
    updated = {}
    for page, (topic, heading) in PAGES.items():
        path = root / page
        before = path.read_text(encoding="utf-8")
        after = apply_section(before, render(topic, heading, source), names)
        if after != before:
            updated[path] = after
    if args.check:
        if updated:
            print("Stale testimonials: " + ", ".join(p.name for p in updated), file=sys.stderr)
            return 1
        print(f"Verified generated testimonials on {len(PAGES)} pages.")
        return 0
    for path, contents in updated.items():
        path.write_text(contents, encoding="utf-8")
    print(f"Generated testimonials on {len(updated)} of {len(PAGES)} pages.")
    return 0


if __name__ == "__main__":
    sys.exit(run())
