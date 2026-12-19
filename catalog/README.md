# Public catalog

This directory is the public site at [https://codebyben.dev](https://codebyben.dev).

The repository root still builds the private preview. That preview is not the site on the custom domain. The live catalog was deployed by hand to the Worker `codebyben-public`. Its original source was not in this repository, so the published files were copied from the live site on 2026-12-19. Cloudflare's analytics beacon was removed from the copied HTML. The Foundry pages were then rewritten to describe the Foundry repository. On 2026-12-19 this catalog was deployed to `codebyben-public`. GitHub Actions still skips that deploy until `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are set.

Serve the copied files locally with any static server. The Worker in `catalog/worker` matches the live deploy, and it also allows `localhost` so `wrangler dev` can serve it. On push to `main`, `.github/workflows/deploy.yml` deploys `codebyben-public` from `catalog/wrangler.jsonc` when the Cloudflare secrets are set.

Foundry on this catalog:

- Walkthrough: `/foundry`
- Human doc: `/docs/foundry`
- Agent reference: `/agents/foundry`
- Source: [https://github.com/codebyben001/foundry](https://github.com/codebyben001/foundry)

The other project pages describe the repository fixtures. TraceCanvas has no public source repository; the interactive page and `/tracecanvas-assets/TraceCanvas.zip` are the published demo.

The hosted Foundry demo is mock-only. It does not run test commands or open a pull request.
