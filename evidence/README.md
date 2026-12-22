# FilePilot evidence

Each entry links one stage to the decisions, artifacts and checks available when it closed. A written acceptance criterion describes a future test. Only an observed run can establish its result.

| Stage | Record | Supporting material |
| --- | --- | --- |
| 01 · Understand | [Stage record](01-understand.md) · `6aedf72` | [Requirements and fixture](../docs/01-understand.md) · [Working rules](../AGENTS.md) |
| 02 · Plan | [Stage record](02-plan.md) · `fbd0394` | [Architecture](../docs/02-architecture.md) · [IPC](../docs/ipc-contracts.md) · [File safety](../docs/file-operation-safety.md) · [Build gates](../docs/implementation-plan.md) |
| 03 · Build | [Stage record](03-build.md) · `bcea785` | [Source workflow](../README.md) · [Synthetic preview](screenshots/03-build-preview.png) · [Check log](logs/03-build.txt) |
| 04 · Test | [Stage record](04-test.md) · `ff9b338` | [Acceptance matrix](../docs/04-test-plan.md) · [Defects](../docs/defects.md) · [Check log](logs/04-test.txt) |
| 05 · Debug | [Stage record](05-debug.md) · `832f547`, `e0ec4c3`, `5f0aa1b`, `c13b97d` | [Investigation](../docs/05-debugging-report.md) · [Before](logs/05-debug-before.txt) · [After](logs/05-debug-after.txt) |
| 06 · Review | [Stage record](06-review.md) · `61b5664`, `9b23797` | [Release review](../docs/06-code-review.md) · [Before](logs/06-review.txt) · [After](logs/06-validation.txt) · [Settings warning](screenshots/06-settings-paused.png) |
| 07 · Deploy | [Stage record](07-deploy.md) · `c1f78e3` | [Release report](../docs/07-release.md) · [Validation](logs/07-release.txt) · [Packaged preview](screenshots/07-packaged-preview.png) |

## How to add a stage

1. At the start, capture the original prompt and actual model and reasoning effort. Ask for missing settings. Record unknowns explicitly and keep the guide's suggested selection separate. Include reasons for the choice and any changes.
2. In `evidence/NN-stage.md`, record date, objective, prompt, tools actually used, key alternatives and decisions, changed paths, failures and remedies, outstanding risks and the proposed commit. Link the relevant requirements by ID.
3. Record commands, exit status, environment, measured results and limitations. Use **Passed** for observed success, **Failed** for an observed failure, **Skipped** for an inapplicable check and **Not run** for anything unverified. Never infer a successful launch from a build or a successful undo from a move.
4. Save short sanitized logs under `evidence/logs/` and genuine cropped screenshots under `evidence/screenshots/`, prefixed by stage number. Include the prompt, selector and final summary when available. Use only synthetic files for product examples. Omit personal names, private absolute paths, unrelated windows, credentials, file contents and private logs. Record any missing captures explicitly.
5. Review status, unstaged changes and new files. Stage only intended paths, check the staged diff and commit locally. Verify the resulting hash with `git rev-parse --short HEAD`. Add that hash to later evidence or the final summary once it exists. Keep binary releases out of Git.
