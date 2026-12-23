# Self-host CodeByBen

The portable skill is a folder of instructions and bundled static resources. It does not install a CLI, provision a Worker or run a checkout. First use reads the bundled files. It does not download resources.

## Import

For another Agent Skills host, import the unzipped `codebyben/` directory as a local skill. Place it under `.agents/skills/codebyben/` only where that host documents that convention. Do not assume every agent host supports import.

## Serve a private copy

Serve `codebyben.zip` as a download on the team's own static origin, or copy the archive through an approved internal file share. Do not look up skill resources on a remote host at runtime. The publisher does not host a personal instance.

## Edit a team copy

Keep team edits in the team's own exported source tree.

1. Change a guide or `assets/defaults.json` in that tree.
2. Keep the evidence rules in `references/contract.md`. Preferences still cannot change evidence, outcome or release authority.
3. Diff that tree against a later upstream export.
4. Reapply the team changes to a new copy of the upstream export.

A narrow Git marketplace export follows in the packaging work. This archive is the portable skill only.

Published samples stay invented and scripted. No live model was scored. The invented migration stays BLOCK because its checkpoint is stale. A person decides production. Passing checks grant no release authority. Do not merge, deploy or publish.
