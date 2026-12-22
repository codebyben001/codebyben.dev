# codebyben.dev

The public catalog is `https://codebyben.dev`. Install the skills first. Use Factory Core to check a local change. The invented migration sample stays blocked. No live model was scored.

Install the skills stack with this command:

```sh
npx skills@latest add codebyben001/codebyben.dev
```

Skills copy agent instructions. They do not install the Factory Core CLI. A person who must run that CLI clones the GitHub repository:

The first line runs `init` as soon as the clone succeeds. Use a fresh destination. Run only the part before `&&` first. Check the origin and revision, inspect the clone and review the project's scripts. Then run the Node command from the approved project. Before reuse, confirm the origin and revision still match. Never update the checkout without approval.

```sh
git clone --depth 1 https://github.com/codebyben001/factory.git "$HOME/.cache/codebyben-factory" && node "$HOME/.cache/codebyben-factory/bin/factory.mjs" init
git -C "$HOME/.cache/codebyben-factory" remote get-url origin
git -C "$HOME/.cache/codebyben-factory" rev-parse HEAD
```

For an existing checkout, check the two Git results before you run the last line.

```sh
git -C "$HOME/.cache/codebyben-factory" remote get-url origin
git -C "$HOME/.cache/codebyben-factory" rev-parse HEAD
node "$HOME/.cache/codebyben-factory/bin/factory.mjs" init
```

`@codebyben/factory` is not published on npm. The helper at https://codebyben.dev/install.sh stays available for inspection. Do not pipe a downloaded script into a shell.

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

The public catalog files are in `catalog/`. Open `https://codebyben.dev` for the published site. This preview is not that catalog.

## Release path

To rerun the invented [release path](https://codebyben.dev/path), follow the steps below. Fetch the site checkout and the eleven tools with this command. It sets `CODEBYBEN_REPOS`. This line downloads and runs a script. Run the part before `&&` on its own. Inspect `/tmp/codebyben-setup.sh` before you source it. Then run the release path from the site checkout.

```sh
curl -fsSL https://codebyben.dev/setup-checkouts.sh -o /tmp/codebyben-setup.sh && . /tmp/codebyben-setup.sh
cd "$CODEBYBEN_REPOS/codebyben.dev"
bash catalog/prepare-release-path.sh
node catalog/release-path.mjs
```

Expected: exit 0, `Decision BLOCK`, and `Checker passed`. The samples are scripted. No live model was scored.

## Optional add-on

Docket ranks decisions that need a person. The skill is in the default install. Running Docket stays optional. It is not one of the eleven-tool checkouts.

```sh
git clone https://github.com/codebyben001/docket.git
cd docket
node docket.mjs demo
```

Hitch files the hitch an agent hit. The skill is in the default install. Running Hitch stays optional. It is not one of the eleven-tool checkouts.

```sh
git clone https://github.com/codebyben001/hitch.git
cd hitch
node hitch.mjs demo
```

The sample is invented and scripted. No live model was scored. A person still decides. Do not merge or deploy.
