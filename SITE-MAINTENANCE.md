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
