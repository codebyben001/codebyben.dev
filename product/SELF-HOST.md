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

## Git marketplace export

Export a team marketplace with `node scripts/build-plugin.mjs --mirror <empty-directory>`. That directory contains both marketplace descriptors, the complete `plugins/codebyben-skills/` subtree and `LICENSE`.

1. Import that directory into the team's own approved Git remote.
2. Verify the remote revision before use.
3. Use that remote as the marketplace add argument for Claude Code and for Codex.
4. Keep the plugin id `codebyben-skills@codebyben`.
5. Never register two marketplaces with the same name in one profile. Demonstrate official and team copies side by side in separate temporary profiles.

Skill execution reads bundled files. It does not hard-code a marketplace origin.

## Upgrade from v1

The installer does not delete or auto-replace an installed skill.

1. Export local edits from the installed v1 copy or from a team source tree before changing the host profile.
2. Disable stale v1 copies in the host manager. Do not delete a customized copy until the export is saved.
3. Install `codebyben-skills` `2.0.0` and start a fresh session.
4. Verify one exposed CodeByBen skill, then read `assets/review.html` and `assets/result.schema.json` from an unrelated workspace.
5. To roll back, disable v2 in the host manager and re-enable the retained v1 copy.

Marketplace and portable installs use CodeByBen 2.0.0. Start a fresh session and check that one CodeByBen skill is enabled. If you see an older copy, save your edits before disabling it.

Published samples stay invented and scripted. No live model was scored. The invented migration stays BLOCK because its checkpoint is stale. A person decides production. Passing checks grant no release authority. Do not merge, deploy or publish.
