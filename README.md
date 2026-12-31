# codebyben.dev

The public catalog is `https://codebyben.dev`. Review the change in front of you. Give your agent a change, a spec or saved results. It shows the evidence and what still needs a person.

Install from [https://codebyben.dev/plugin](https://codebyben.dev/plugin). Copy this request:

```
Use CodeByBen to review this change visually. Show me what could break.
```

Skills deliver instructions and bundled static resources. They do not install a CLI, provision a Worker or run a checkout. Installation does not run tests, download a runtime or perform work by itself. Marketplace and portable installs remain on 2.0.0. The Install page also offers the opt-in Review 2.1.0-preview.3 skill and earlier pinned versions, including 2.0.1. Start a fresh session with one enabled Review skill; save local edits before disabling an older copy.

The published samples are invented and scripted. No live model was scored. The invented migration stays BLOCK because its checkpoint is stale. A person decides production.

The repository root also builds a private preview. That preview is a separate Astro page. It is not the public catalog.

## Factory preview

[Factory](https://factory.codebyben.dev/) is a separate three-skill kit for coding agents. With Node.js 22.20.0 or newer, the optional Vercel skills CLI installs it into your project:

```sh
npx skills add codebyben.dev
```

This command installs the default 0.1.0-preview.19. The Factory site lists the opt-in version. Select all three Factory skills, your supported host and project scope. Review the selected local copies before reopening your project. No Factory runtime is installed.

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

Optional local prose check for canonical public Markdown source files only. This is advisory. It does not rewrite files, send prose over the network, or ship in the CodeByBen skill ZIP. Installed public skills and rendered site-page prose are not scanned. The build uses vendored source pinned at commit `5c5bec8bc8e09fdbd986ee1574060a2277d9e5b9` (tree `a0b31ea2ab4c0a6ea0317799bc24cc343b4a9b16`), dual-licensed MIT OR Apache-2.0. The local binary is not claimed to be byte-reproducible.

```sh
node scripts/build-ai-slop-lint.mjs
node scripts/prose-check.mjs brief --profile readme
node scripts/prose-check.mjs check README.md --profile readme
```

Expected: the build stages the pinned source in a fresh private temporary directory and compiles it with a verified local rustc/Cargo pair of 1.85.0 or newer. It honors a safe explicit `RUSTUP_TOOLCHAIN` value and a directory `rust-toolchain` or `rust-toolchain.toml` pin from the repository working directory. On macOS it also passes a validated `SDKROOT` or `DEVELOPER_DIR` when those values are present. If the explicitly selected or directory-selected toolchain is missing or older than 1.85.0, the build fails closed with a short sanitized reason and does not fall back to a different toolchain. Toolchain discovery sets `RUSTUP_AUTO_INSTALL=0` and checks `rustup toolchain list` before requesting a named channel, so a missing valid channel fails closed immediately and is never installed over the network. If no explicit or directory pin is set and the default compiler is older than 1.85.0, the build uses the already-installed 1.85.0 toolchain when that toolchain is present and otherwise fails closed. It does not install a toolchain and does not publish a persistent executable under `.cache/`. Each `prose-check` run rebuilds that private binary, copies validated input bytes into the same private directory, runs the binary, and deletes the directory on exit. Persistent `.cache` files are not executed. The local binary is not claimed to be byte-reproducible, and a host compiler newer than 1.85.0 may be used when it is the default verified toolchain. The wrapper always passes `--no-config`, prints rule IDs, counts, and file/line locations, and exits 0 for style or `--against` findings. `--against` summaries print each current diagnostic once and label a polarity change as an added, dropped, or changed negation without printing the original prose. JSON `droppedCount` counts actual dropped anchors only, including a dropped negation. JSON `changedCount` counts added or otherwise changed negation polarity. The headline names dropped anchors only when `droppedCount` is greater than zero, and names added/changed only when `changedCount` is greater than zero. Exit 2 means a tool failure. Error text is a short sanitized reason and never includes raw tool output. Allowed inputs are the canonical public Markdown source files listed in `scripts/ai-slop-lint-lib.mjs`. Inputs larger than 256 KiB fail closed with no partial counts. JSON tool output larger than 4 MiB fails closed with no partial counts. Generated mirrors, HTML/JS, fixtures, installed skill copies, rendered site pages, and private notes are refused. Do not run `init` or load packs. After a revision of an allowed file, `--against` can flag lost numbers, URLs, inline code, or a changed negation for review. Those flags are not proof of meaning: in the vendored checker, a swapped negation can pass, a lost duplicate number can pass, and an unchanged contrast sentence can falsely report an added negation.

Every `--against` run also applies a local fact guard in `scripts/ai-slop-lint-fact-guard.mjs` to the same validated input bytes. The guard prints its own `fact guard` lines after the existing summary, adds a `factGuard` object to the JSON output, exits 0, and leaves `droppedCount` and `changedCount` as they are. It prints only fixed labels, counts, and line numbers. `lostDuplicates` counts removed repeats of a number, URL, or inline code span that still appears at least once. Fully removed anchors stay in `droppedCount`. `swappedNegations` counts negations that moved between or within clauses whose other words are identical. The output lists up to 10 of those lines in the revised file. `contrastExemption` is true when the vendored checker reports an added negation, the contrast sentences are unchanged, and the total negation count is the same in both drafts. The same 256 KiB input cap applies, and a failed run exits 2 before printing any guard counts. A swapped negation can still pass when the surrounding clause is reworded. Keep facts, quotes, code, and brand voice. A person still decides what to change.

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
