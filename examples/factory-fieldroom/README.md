# Fieldroom: reschedule without losing a reservation

Fieldroom is a small synthetic equipment reservation app. The original eight-file [starter](starter) supports booking, availability and cancellation. It has no rescheduling implementation, uses fictional local demo identities and does not model production authentication. Copy only the starter into a fresh project; see its [local run instructions](starter/README.md).

Install Factory from that project:

```sh
npx skills add codebyben.dev
```

Ask in your own words:

> Let members reschedule their equipment reservations without losing the original slot if the new one is unavailable.

If you want Factory by default, add the optional project instruction from the [Factory guide](../../product/factory/README.md), or explicitly select its skill in your host.

The [preview.17 activation observation](preview17-activation/README.md) records two actual isolated runs of this goal: explicit selection and a natural prompt with the opt-in rule. Both loaded the exact same skill source and passed the independent fixed checks, but neither completed native coordination discovery or its own tests; both had separate UI intent risks and remained HOLD. One run per path is not a causal comparison.

The [starter manifest](starter-manifest.sha256) identifies the exact pristine eight files (source tree `b9547aff3a68e1c4e903e5d289ceb12f2d8cc917`). The original tests are included; the model-generated implementations and independent held-out acceptance grader are not. The report records observed trial results rather than offering a reproduction of private model sessions or the full independent score.
