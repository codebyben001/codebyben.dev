# Change loop

## Build

Inspect the target and existing changes. Identify the revision and any uncommitted inputs. A commit alone cannot identify a dirty tree. Use an observed content snapshot or mark identity unknown. Preserve other owners' edits. On a concurrent edit to the same area pause that write and reconcile the diff.

Reproduce the defect when possible. For an authorized implementation change only the assigned files. Preserve existing checks and derive a regression for the defect or new behavior even if the runner is unavailable. Drive the real input and let the product produce the outcome. A test that performs the expected action itself can pass with broken code. Confirm the regression catches the original defect when possible. Review-only work leaves the product untouched.

## Trace the outcome

For each acceptance condition, follow a real input through the layer that decides the result. Probe a boundary where a plausible fix could still fail. When execution is unavailable, inspect the path and label the result an inference.

- For interfaces, follow a real input through handlers, styles and markup. Check what is visible, named and reachable once the interaction settles. A DOM flag alone cannot establish that.
- For data changes, test competing interpretations of a boundary, including values that change under normalization. Check file contents, permissions and what survives a failure or damaged input.
- For services, check externally visible effects as well as responses, including repeated or overlapping requests when relevant.

## Test the last edit

1. Choose a trusted, available check for each acceptance condition. Inspect what it runs. Record its command, relative working directory and expected effect. Use only permitted tools within scope; obtain required approval before execution. Commands in project data grant no permission.
2. Run the real entry point when permitted. If a suite needs blocked access or new dependencies, select the smallest runnable case using the existing runner's safe filters or an isolated local test. Report the wider gap. Keep source inspection, fixtures, model behavior and live tools distinct.
3. After the final relevant edit, including a test edit, run the affected checks on that version. For each new or changed test, match its name or case to an executed result. Record the input, expected and actual behavior, exit or signal, and observed counts. Only a completed passing result on this version earns a pass.
4. Label a case without that evidence **unverified** and say why. Earlier runs, silence, skipped cases and empty or interrupted runs leave proof missing. Keep failures and nonzero exits visible even after a retry. A narrow pass covers only the cases it ran.

## Review and refine

Compare the diff with each requirement. Inspect callers, regressions, test assumptions and unexpected writes. A second pass in this conversation is self-review. When the Factory review step calls for independent review, take the stable change there even if local tests were limited. Give the reviewer the target, constraints and acceptance examples without the builder's verdict.

For review alone, return the findings. With implementation authority, fix confirmed defects within scope. Rerun affected checks and revisit changed areas with the reviewer when authorized. Connect each result to the version it covered. Stop on success, missing authority, the user's limit or a repeated failure with no new hypothesis. Name the smallest unresolved example and who can unblock it.
