# FilePilot defect register

Stage 4 reproduced three defects on Build commit `bcea785`. All three remain open for Debug. The relevant fixtures showed no unexpected loss or overwrite.

| ID | Severity | Status | Effect |
| --- | --- | --- | --- |
| FP-04-01 | Medium | Open | Nonnumeric minimum-size input triggers a parsing exception. |
| FP-04-02 | Medium | Open | A move refused before destination preparation disappears from history after restart. |
| FP-04-03 | Low | Open | Canceling confirmation leaves an enabled action for the expired preview. |

## FP-04-01 · Nonnumeric minimum size throws

- **Reproduce.** Add a rule with Match set to **Minimum bytes**, set the value to `five` and submit it, or run the focused Vitest command below against the same schema.
- **Expected.** Validation returns an invalid-rule result, with saved rules preserved.
- **Observed in Vitest.** `safeParse` threw `SyntaxError: Cannot convert five to a BigInt`. The numeric refinement at [contracts.ts](../src/shared/contracts.ts) ran even though the preceding regex rejected the input. The IPC handler invokes parsing before its method error handler. The focused test establishes the exception at the schema boundary.
- **Acceptance impact.** AC-04. [Regression test](../tests/04-rules.test.ts) · [Log](../evidence/logs/04-test.txt)

```powershell
npm.cmd test -- tests/04-rules.test.ts -t 'returns a validation error'
```

## FP-04-02 · Preflight failure disappears from history

- **Reproduce.** Preview a supported file assigned to a missing destination folder. In the fixture, inject Windows access denied when the selected row is rechecked before folder creation. Apply, then reload the journal as a fresh session.
- **Expected.** The denied row appears in durable history with its failure result, and the selected folder remains unchanged.
- **Observed.** The immediate result reported `WINDOWS_5` and the before/after fixture inventory matched. After journal reload the batch had no per-file entry. The preflight catch path in [workspace.ts](../src/main/workspace.ts) returns an outcome to the caller while the move-intent path has yet to begin.
- **Acceptance impact.** AC-08. [Regression test](../tests/04-faults.test.ts) · [Log](../evidence/logs/04-test.txt)

```powershell
npm.cmd test -- tests/04-faults.test.ts -t 'access denied before folder creation'
```

## FP-04-03 · Canceling leaves an expired Review moves button

- **Reproduce.** Use the demo, scan, build a preview and select **Review moves**. Cancel the confirmation. Select **Review moves** again.
- **Expected.** The action clears or becomes disabled when the main process invalidates the preview. The user can build a fresh preview.
- **Observed in Electron.** The first cancel preserved all fixture paths and hashes. **Review moves** remained enabled. The next click displayed “This preview expired. Build a fresh preview.” The main process clears its plan after cancellation. The renderer error path preserves the displayed plan and selection.
- **Acceptance impact.** AC-05 and AC-16. [Desktop check](../scripts/test-desktop.mjs) · [Screenshot](../evidence/screenshots/04-test-canceled-preview.png) · [Log](../evidence/logs/04-test.txt)

```powershell
npm.cmd run build
node scripts/test-desktop.mjs
```
