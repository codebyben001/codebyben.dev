# Model-free review regression replay

The reviewer found revival of an already observed expired invitation after an injected clock rollback. This independent replay needs only Node 24 and a temporary directory, no provider subscription or network beyond the in-memory local test server.

From the evidence directory:

```sh
scratch=$(mktemp -d)
cp -R synthetic-output/. "$scratch/"
cp before-review-workspace.mjs "$scratch/workspace.mjs"
(cd "$scratch" && node --test --test-name-pattern='an observed expiry stays final if the clock moves backward' workspace.test.mjs)
# Expected red on exact pre-fix workspace module; the final regression is intentionally not patched into it.
cp synthetic-output/workspace.mjs "$scratch/workspace.mjs"
(cd "$scratch" && node --test --test-name-pattern='an observed expiry stays final if the clock moves backward' workspace.test.mjs)
# Expected green on exact final workspace.
```

This replay deliberately swaps only the exact before/final workspace module in a disposable copy. The HTTP server is byte-identical across the relevant before/final native test inputs. See recorded independent actual HTTP outcomes in `independent-expiry-rollback.json`. The original model output and prior report remain unchanged. The full actual final authors' suite can also be replayed via `node --test workspace.test.mjs` in `synthetic-output/`.
