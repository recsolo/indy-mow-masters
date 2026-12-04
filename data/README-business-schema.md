# Local business and service JSON-LD

Edit `business-schema.json` for the site's shared business identity. Its business
identifier is `https://www.indymowmasters.com/#business`. The address identifies
only the city, state and country for a service-area business; never add a home
street address, precise coordinates or an unverified business profile link. If
a confirmed profile is added to `sameAs`, use the profile URL, not a review form
or results page. Do not add testimonials or aggregate ratings to business schema.

Run `python3 scripts/apply-business-schema.py` after the canonical and price
generators. Use `python3 scripts/apply-business-schema.py --check` and
`python3 scripts/test-business-schema.py` to check for drift and regressions.
Vercel serves the checked-in HTML; include the regenerated pages with source changes.

The generator updates existing Indy Mow Masters business and top-level Service
entities only. Each Service is identified by its own canonical route and points
back to the shared business. Service-specific areas, Offers, breadcrumb entries
and FAQ copy stay with their existing page data. Service-specific dollar ranges
belong in Offer markup, not on the company-wide LocalBusiness identity.
