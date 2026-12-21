# Hitch

## Beside the factory

Hitch is an optional add-on. It is not required for the skills install or the eleven-tool checkout. The [release path](https://codebyben.dev/path) still ends at the human gate.

This tool has one job: file the hitch an agent hit. An agent reports what failed, where, a workaround if there is one, and evidence. Hitch collapses repeats, prints a triage list a person or coordinator can hand to fixers, and can point a fixed item at a pull request URL. It does not merge.

This is not a hosted fleet service. It does not scan machines. The published sample is invented and scripted. No live model was scored.

## One command

From the site checkout:

```bash
node addons/hitch/hitch.mjs demo
```

Expected: exit 0. Eight invented reports become seven issues. The checkout flake is reported twice and collapses to one item. The triage list groups the issues by priority. One item is linked to `https://github.com/example/invented-factory/pull/4`. Hitch does not merge that pull request.

```bash
node --test addons/hitch/test/*.test.mjs
```

## File a report

```bash
node addons/hitch/hitch.mjs report \
  --title "Staging deploy dropped" \
  --failed "The staging deploy exited before the worker published." \
  --where "staging-west deploy" \
  --evidence "wrangler deploy ended with timeout waiting for the publish step" \
  --workaround "Retry the staging deploy once." \
  --agent "Codex" \
  --machine "north-1" \
  --priority high \
  --tags deploy
```

A later report with the same title, place, and failure is stored as another sighting of the same issue.

## Triage and link

```bash
node addons/hitch/hitch.mjs triage
node addons/hitch/hitch.mjs link --id hitch-1 --pr https://github.com/example/invented-factory/pull/4
```

The default store is `hitch-store.json` in the current directory. Pass `--store` to choose another file.

## Limits

Hitch does not open, merge, or deploy a pull request. A person decides. Do not put secrets in a report. Hitch refuses a report that looks like a private key or token. Do not scan a system you were not asked to test.
