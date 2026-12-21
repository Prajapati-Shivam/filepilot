# Stage 5 — Debugging report

On 2026-12-21, all three [Stage 4 defects](defects.md) reproduced on `ff9b338`. The [baseline run](../evidence/logs/05-debug-before.txt) failed two Vitest assertions and one desktop check. The [verification run](../evidence/logs/05-debug-after.txt) passed all three regressions. Tests used disposable synthetic folders. No unexpected changes to file paths or contents were observed.

## FP-04-02 · Keep refused operations in history

**Why this came first.** An incomplete history makes a partially completed batch harder to reconcile. The [fault test](../tests/04-faults.test.ts) injected access denied during the source recheck before creating a destination folder. The caller saw `WINDOWS_5` and the original inventory was intact. Reloading the journal returned no batch for the refused file. History should retain that reason without offering recovery or undo.

**Cause and change · `832f547`.** [Workspace.apply](../src/main/workspace.ts) checks the destination and source before recording a move intent. Its error handler returned the refusal only in memory. [Journal.list](../src/main/journal.ts) built batches from intents, so replay had no record to display. Writing a synthetic intent followed by a result could leave a fictitious pending move if the process stopped between appends.

A single synced `skipped` record now captures the operation, batch, root, name, time, direction and reason when the check fails with a healthy journal. History preserves insertion order. Recovery and undo consider only actual intents. If the append fails, the journal becomes unhealthy and later rows stop.

**Verification.** After reload the refusal retained its reason, with no pending work or undo. Injecting a full disk during refusal logging stopped both rows before any filesystem mutation. In the [NTFS test](../tests/04-windows.test.ts), the fixture changed `a.txt` after preview. The comparison inventory was taken after that edit and before applying the batch.

| File | Observed after apply and reload | Undo preview |
| --- | --- | --- |
| `a.txt` | Stayed at its path with the edited digest. History reported “Source changed. Scan again.” | Excluded |
| `b.txt` | Moved to `Documents/b.txt` with the same digest. History reported “Moved”. | Eligible |

Both entries appeared in order and the batch had no pending work. Earlier missing outcomes cannot be reconstructed. The new reader supports the existing intent and result format. By code inspection, an older reader will pause writes when it encounters a new `skipped` record. Downgrading was not tested.

## FP-04-01 · Reject malformed minimum sizes safely

**Reproduction.** The [rule regression](../tests/04-rules.test.ts) submitted `five` as Minimum bytes. Validation should reject the value. Instead `safeParse` threw a `SyntaxError` during conversion to `BigInt`.

**Cause and change · `e0ec4c3`.** The numeric refinement still ran after the regex failed. The [IPC handler](../src/main/index.ts) parses input before entering its method-level error handler. The [shared schema](../src/shared/contracts.ts) now checks decimal syntax and length before attempting conversion in the same short-circuit expression. This keeps exact values above JavaScript’s safe integer limit and protects every caller of the schema.

**Verification.** The settings command rejected ten malformed or out-of-range strings and accepted four valid boundaries or representative values, including `0` and `9223372036854775807`. After restart, [Electron](../scripts/test-desktop.mjs) showed the standard validation message for `five`. The saved settings and revision matched the snapshot taken before submission.

## FP-04-03 · Retire canceled previews

**Reproduction.** Canceling Review moves preserved paths and digests but left seven rows selected and the button active. Clicking again returned an expired-preview error. A canceled plan should be unavailable immediately.

**Cause and change · `5f0aa1b`.** The [main process](../src/main/index.ts) invalidated the plan and returned a cancellation error. The [renderer](../src/renderer/app.tsx) only cleared its plan on success. The renderer now clears the plan and selection when the review promise settles, for moves and undo. It retains the completed scan after cancellation so the user can build a new preview. This avoids relying on a particular error message or reusing a submitted plan.

**Verification.** Compare the [original view](../evidence/screenshots/05-debug-before.png) and [corrected view](../evidence/screenshots/05-debug-after.png). Review moves became disabled and a fresh preview offered seven rows again. The [smoke test](../scripts/smoke.mjs) confirmed six moves, restarted Electron and canceled undo. The moved inventory stayed unchanged. A fresh, confirmed undo restored all 13 original file paths and hashes.

## Verification boundaries

The [stage record](../evidence/05-debug.md) lists the Windows results and limitations. One file-symlink case remains unverified because creation required unavailable privileges. The destination-junction test passed. These fixes address the three recorded failures. The wider coverage limits in the [test matrix](04-test-plan.md) still apply.
