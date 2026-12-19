# codebyben.dev

Private preview of Hassen Ben Slama's site. One editorial page: selected work, experience, writing, and contact. The comparison table is a checked-in EvalBench fixture. It does not score a live model.

## Run locally

```sh
pnpm dev
```

Astro serves the page at http://127.0.0.1:4321. The page is readable without JavaScript. The theme follows the system until a choice is saved in this browser.

To serve the Worker, including the preview gate:

```sh
pnpm build
pnpm preview
```

Wrangler serves http://127.0.0.1:8787. When `PREVIEW_PASSWORD` is set, the Worker requires HTTP Basic auth with user `preview`. When the secret is unset, the page is served without a password. Every response sends `X-Robots-Tag: noindex, nofollow`.

## Tests

```sh
pnpm test
```

Expected: the unit tests pass, including the auth gate and the theme script.

```sh
pnpm build
pnpm check:links
```

Expected: the build writes `dist/` and the link checker prints `links ok`. It fails if an internal link or anchor is missing, or if an external link answers with an error.

```sh
pnpm exec playwright install chromium
pnpm test:e2e
```

Expected: Playwright passes the page at 390px and 1280px in light and dark, keyboard use of the theme control, and an axe scan with no violations. It also starts `wrangler dev` with `PREVIEW_PASSWORD` set and checks the toggle through the Worker: no CSP console errors, the click changes `data-theme` and `aria-pressed`, the choice survives reload, and a first visit follows the system theme. Run `pnpm build` first.

```sh
pnpm lint
pnpm format:check
pnpm typecheck
```

Expected: each command exits 0.

## Bundle

The preview Worker is `codebyben-preview` on workers.dev, with no routes or custom domains. The public catalog is `codebyben-public` on `codebyben.dev`. GitHub Actions deploys both on push to `main` when `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are set. If either secret is missing, the deploy job skips. A local bundle only:

```sh
pnpm build
pnpm exec wrangler deploy --dry-run --outdir dist/worker-bundle
```

Expected: Wrangler writes a bundle for `codebyben-preview` and does not publish it.

## Flags

Foundry and AgentScope are off unless `preview.foundry.enabled` or `preview.agentscope.enabled` is set in `src/data/site.ts`. Their links are the `url` values next to those flags. EvalBench stays on. `preview.evalbenchComparisonUrl` is `https://evalbench-preview.benslamahassen5-cloudflare.workers.dev/compare?base=11111111-1111-4111-8111-111111111111&candidate=22222222-2222-4222-8222-222222222222`. `preview.evalbenchSampleUrl` is `https://github.com/codebyben001/evalbench#fixture`, the section with `pnpm fixture`.

The public catalog on `https://codebyben.dev` is not this preview. Its recovered files and the updated Foundry docs are in `catalog/`.
