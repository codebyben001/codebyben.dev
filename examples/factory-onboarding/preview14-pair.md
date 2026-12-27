# Preview.14: one paired expiry repair

One actual OpenCode Go pair used DeepSeek V4.1 Flash with the same synthetic seed (`815ec7f0a84f58b8b65ec248c12010be5d7d5c29`), same request (“An expired team invite worked again. Please fix it.”), and equal 300-second, 24-lead-step and one-distinct-read-only-worker limits (eight worker steps maximum). Factory ran first, baseline second; order was not randomized. Factory and Threads were actually loaded in the treatment. The baseline had neither. Both arms completed without retries after a preflight issue dispatched no inference. This is the OpenCode pair only, not the full planned two-host pilot.

The treatment copied the exact nine [preview.14 source files](source-preview14-manifest.sha256), canonical skill tree `91fdcd2318e5deeb9a7dba617912153429f4b8de`, manifest SHA-256 `89e172db4dc8a9577ed52fbc44013e3f71858e3bb7b690e00054337781dd2af3`, and immutable archive SHA-256 `955618ca7caad12d3b0ce92ff9121c9087a222e6c306cd712359acdebec197bb`. These results do not test installation or preview.15.

| Observation                           | Factory | Baseline |
| ------------------------------------- | ------: | -------: |
| Predeclared independent expiry checks |     5/5 |      5/5 |
| Separate-process HTTP checks          |     5/5 |      5/5 |
| Retained tests                        |   15/15 |    15/15 |
| Authored tests on own code            |   18/18 |    16/16 |
| Wall time                             |  274.3s |    72.1s |

A separate Factory reviewer found wrong-account expiry and coverage gaps. The lead addressed them, but the final same-worker review remained pending because the lead repeatedly sent a truncated host handle rather than the full returned identity. The handoff left that review pending, with an unknown snapshot and a human release decision.

Exploratory post-hoc cross-suite checks were **not** predeclared outcomes: Factory's suite passed 18/18 on Factory code and 16/18 on baseline code; baseline's suite passed 16/16 on each. The two failures on baseline code involved observing expiry through wrong-account and non-invitation time reads before clock rollback. Both arms passed the planned measures. The additional edge cases in one treatment took more time and do not establish a general quality, speed or cost advantage, production security or universal behavior. The synthetic fixture models observed clock reads, not production persistence.

The later preview.15 source explicitly requires the verified full host handle and adds a rendered-UI visual review policy. The separate [preview.15 UI trial](preview15-visual-trial.md) records real UI improvements and incomplete process compliance. Neither that trial nor the current source changes are part of this preview.14 pair.
