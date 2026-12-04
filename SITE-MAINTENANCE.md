# Indy Mow Masters website maintenance

This is the static HTML/CSS/JavaScript website for `https://www.indymowmasters.com`, with Vercel rewrites for marketing pages and Node.js functions under `api/`. There is no Next.js app, npm install, output folder, or custom Vercel build command. Vercel serves the checked-in HTML; the local scripts keep its public markup consistent and readable without JavaScript.

## Edit and verify

From the repository root with Python 3 and Node.js:

```sh
python3 scripts/build-site.py
python3 scripts/build-site.py --check
```

Run the first command after editing a shared source and include the resulting HTML in the same commit. The second verifies the rendered HTML without changing it. Both commands check site routes, internal links, structured data, JavaScript syntax, and mocked account regressions. No credentials or live booking/payment requests are needed.

- **Mowing prices:** Edit the shared pricing data rather than changing individual offers. Current starting rates for small, medium, and large lawns are $45/$55/$70 weekly and $50/$65/$80 every other week or one-time. Monthly prepaid recurring service saves $5 per cut. The overgrowth estimate add-on remains $35.
- **Shared navigation and footer:** Edit the shared chrome templates and regenerate the branded pages. Keep the application-specific account/owner shells, Talk to Rook widget, Google verification file, and separately branded GoldKnock waitlist out of the marketing shell.
- **Mobile contact bar:** The shared footer displays Call Now and Text a Photo below 768 px. Route-specific SMS drafts are defined by the shared chrome generator; the client-side helper handles iPhone and Android link formats.
- **Testimonials:** Add genuine, attributed review copy to the shared review data. Tag only a service actually identified in the review. The generator prioritizes service matches and leaves source-only TODOs when more service proof is needed; do not create sample customers or fake ratings.
- **Routing and SEO:** Update `vercel.json`, sitemap, and self-referencing metadata together when paths change. Use the HTTPS www production origin. Noindex utilities stay out of the sitemap; do not change the exact account and voice-widget paths that have specialized headers. Keep preview hosts and their protection intact.

## Spring SEO verification

- **Google Business Profile:** The public listing is [Indy Mow Masters](https://g.page/r/Cd_GEPdH7Mj-EAE). The December 4 public profile displayed 5.0 from 20 reviews, (317) 514-2861, a non-www website link, and “Open 24 hours.” Mike confirmed 24-hour business hours on December 4, 2026; the site footer and business markup match. Appointment preferences remain separate. For the website link, use `https://www.indymowmasters.com/?utm_source=google&utm_medium=organic&utm_campaign=gbp`. Change the booking link to the correct public booking destination only once owner delivery is verified.
- **Where leads go:** The marketing forms use Formspree, separate from the authenticated portal booking flow. Verify both with a clearly labeled internal test and check the receiving inbox and owner queue, not just the thank-you screen. Do not use real customer details. The build uses mocks and does not generate leads or bookings. The quote handler and approved source tags can run without an analytics account; a real GA4 or GTM installation is necessary to collect the optional click, successful form and spring signup events. Do not put form answers, address, names or phone numbers into analytics.
- **Indexing and mobile:** In Search Console, check the user-declared and Google-selected canonicals and last crawl for home, mulch, mowing, Avon, Brownsburg and reviews. Request indexing for changed priority URLs if needed; do not submit UTM copies or remove legitimate canonicals. Mobile checks should baseline home, mulch and mowing for field LCP/INP/CLS where available, and label Lighthouse data as lab results. Do not preload the Rook videos or replace the soundtrack. The mulch hero now serves smaller WebP variants; check the selected asset after changes.
- **Local proof:** Add real before/after examples and a matching service link only with the homeowner's permission, with no addresses visible. Keep review requests neutral, optional and without incentives. Do not publish a case study with generated "before/after" imagery or promise a bundle discount without approved pricing.

## Google review feed

The home hero links to the public profile and shows the last verified, explicitly dated Google rating until a live source is connected. The homepage has no hardcoded testimonial carousel. Service testimonials remain verified selections and are not included in structured review data.

`google-review-feed.js` is an optional lightweight display adapter. The homepage does not request a remote widget or JSON feed by default. The [official Business Profile review API](https://developers.google.com/my-business/reference/rest/v4/accounts.locations.reviews/list) requires an approved project and authorized account. Its [content policies](https://developers.google.com/my-business/content/policies) also restrict storage and permitted uses. Only enable a feed from a provider or approved project that permits republishing the review content on this public site. The native Maps iframe available for this service-area listing did not render a review feed. Do not scrape Google Maps or publish OAuth tokens, unrestricted keys or confidential data.

After a permitted source is configured and verified, serve publicly displayable JSON same-origin at `/reviews-feed.json` and add `data-feed-path="/reviews-feed.json"` to the generated homepage review mount in `scripts/apply-testimonials.py`. Its contract is `{source:"Google", rating:4.9, totalReviews:20, updatedAt:"ISO timestamp from a successful source update", reviews:[{stars:5, author:"Original public author",text:"Original review",postedAt:"ISO creation timestamp",googleUrl:"HTTPS Google Maps review URL"}]}`. Preserve Google attribution and review URLs, retain no stale copies beyond permitted terms, and never recompute the overall rating from the 5-star subset. The renderer shows at most three newest verified 5-star reviews by posting date, keeps the unfiltered rating and count, and falls back to the direct Google link if the feed fails or is more than 72 hours old. Run `node scripts/test-google-review-feed.cjs` and test with real results before enabling it publicly.
