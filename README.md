# codebyben.dev

The public catalog is `https://codebyben.dev`. Review the change in front of you. Give your agent a change, a spec or saved results. It shows the evidence and what still needs a person.

Install from [https://codebyben.dev/plugin](https://codebyben.dev/plugin). Copy this request:

```
Use CodeByBen to review this change visually. Show me what could break.
```

Skills deliver instructions and bundled static resources. They do not install a CLI, provision a Worker or run a checkout. Installation does not run tests, download a runtime or perform work by itself. New installs use CodeByBen 2.0.0. Start a fresh session and check that one CodeByBen skill is enabled. If you see an older copy, save your edits before disabling it.

The published samples are invented and scripted. No live model was scored. The invented migration stays BLOCK because its checkpoint is stale. A person decides production.

The repository root also builds a private preview. That preview is a separate Astro page. It is not the public catalog.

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

The preview Worker is `codebyben-preview` on workers.dev, with no routes or custom domains. The public catalog is `codebyben-public` on `codebyben.dev`. A local bundle only:

```sh
pnpm build
pnpm exec wrangler deploy --dry-run --outdir dist/worker-bundle
```

Expected: Wrangler writes a bundle for `codebyben-preview` and does not publish it.

## Flags

Foundry and AgentScope are off unless `preview.foundry.enabled` or `preview.agentscope.enabled` is set in `src/data/site.ts`. Their links are the `url` values next to those flags. EvalBench stays on. `preview.evalbenchComparisonUrl` points at the public EvalBench comparison. `preview.evalbenchSampleUrl` is `https://github.com/codebyben001/evalbench#fixture`, the section with `pnpm fixture`.

The public catalog files are in `catalog/`. Open `https://codebyben.dev` for the published site. This preview is not that catalog. Contributor commands for the invented sample live in the catalog maintainer section of `catalog/README.md`.
