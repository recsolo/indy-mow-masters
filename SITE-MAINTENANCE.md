# Releasing Indy Mow Masters updates

Production is `www.indymowmasters.com`. The production source branch is `master`.

1. In the Vercel project, check that the production domain is assigned to a deployment built from the current `master` commit. If it is behind, identify why before opening a release. If a deployment from a different branch is live, reconcile its changes into `master` before releasing.
2. Branch from `master`, open a pull request, and review the Vercel preview. Confirm the requested change and look for regressions in pricing, the quote form, Client sign in, the Rook videos, and the site music control. The account API intentionally runs only on the production domain.
3. Wait for **Site regression checks** and a healthy preview before merging. Vercel runs the release verifier on every build. Production builds must come from `master`.
4. After production is Ready, run `node scripts/check-live-site.cjs` or use **Live website smoke test** in GitHub Actions. The smoke test checks the signed-out API and does not send credentials, quotes, or payments.
5. If the release fails, select the last verified `master` production deployment in Vercel and roll back. Before resuming releases, fix or revert the bad commit in Git and confirm whether Vercel paused automatic domain assignment after rollback.

The first known-good baseline with the approved prices, quote upgrades, Rook media, and account portal is [commit 17857b4](https://github.com/recsolo/indy-mow-masters/commit/17857b49289182f8c29fb1dc3f86cfe902ed5b77).
