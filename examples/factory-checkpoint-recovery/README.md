# Scripted checkpoint recovery

This replay drives the checkpoint helper from the preview.22 package through an interrupted Team Desk task. It needs Git, Node.js 22.20 or newer and `unzip`.

```sh
node examples/factory-checkpoint-recovery/replay.mjs
```

Pass the path of an installed `.agents/skills` folder to use that copy.

1. A first process copies the [starter](../factory-onboarding/round2/synthetic-starter) into a fresh Git repository, applies the [interrupted R3 output](../factory-onboarding/round3-initial), saves a checkpoint and is killed.
2. A second process resumes. The helper refuses stale, invented and failing claims, a misplaced checkpoint and a handoff after a refused save.
3. The replay applies the [same-session recovery](../factory-onboarding/round3-recovery) and then the [host-assisted fix](../factory-onboarding/round3-host-assisted). Revocation, privacy and expiry rollback checks must pass before the tasks can be marked done.
4. Release stays on HOLD because no independent review exists.

The code changes are retained fixtures applied by the script. No model runs, so the replay says nothing about whether an agent will call the helper.
