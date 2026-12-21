# Stage 5 — Debug

**2026-12-21 · Baseline `ff9b338` · Windows x64 10.0.22631 · Node v24.11.1 · Electron 41.10.7**

The objective was to reproduce the [three open defects](../docs/defects.md), correct their causes and verify file integrity before closing each one. The session reported GPT-6.3 Astra and the user confirmed High reasoning. This matched the guide’s recommendation for tracing journal transitions and state across IPC. No mid-stage switch was reported.

Codex inspected files and diffs, edited source and tests, executed PowerShell and Git commands, ran Vitest, the native helper and Playwright Electron, and inspected synthetic screenshots. The [investigation](../docs/05-debugging-report.md) traces the changes against [AC-04, AC-05, AC-08, AC-13 and AC-16](../docs/01-understand.md).

## Fixes and decisions

| Commit | Decision | Changed files |
| --- | --- | --- |
| `832f547` | Record refusals in a single terminal entry. A two-step artificial intent could leave false recovery work. | `src/main/journal.ts`, `src/main/workspace.ts`, `tests/04-faults.test.ts`, `tests/04-windows.test.ts` |
| `e0ec4c3` | Guard exact integer conversion in the shared schema so renderer and IPC validation agree. | `src/shared/contracts.ts`, `tests/04-rules.test.ts`, `scripts/test-desktop.mjs` |
| `5f0aa1b` | Clear each submitted preview on settlement. Keep the scan available for rebuilding after cancel. | `src/renderer/app.tsx`, `scripts/test-desktop.mjs`, `scripts/smoke.mjs` |

Inspect each fix with `git show <commit>`. The evidence commit updates `docs/04-test-plan.md`, `docs/defects.md` and `evidence/README.md` and adds the debugging report, this record and the four artifacts linked below. Suggested message — `docs: record Stage 5 debugging and verification evidence`.

## Execution results

The [before log](logs/05-debug-before.txt) and [after log](logs/05-debug-after.txt) include commands, flags, exit codes and selected output. Windows integration used `FILEPILOT_NATIVE_TESTS=1` on disposable local NTFS fixtures under the standard account.

| Check | Status | Exit and observations |
| --- | --- | --- |
| Baseline fault and rule tests | Failed | 1 · 20 passed, 2 failed. A denied row vanished on reload and malformed size input threw. |
| Baseline Electron | Failed | 1 · 6 passed, 1 failed. Cancel left Review moves enabled. |
| Native compilation and production builds | Passed | 0 · The helper compiled. The builds completed with existing Rollup warnings about two Zod comments. |
| Focused journal and mixed batch | Passed | 0 · 11 fault and journal tests passed. One targeted NTFS test passed with nine unrelated cases filtered out. |
| Focused rules and analysis | Passed | 0 · 17 passed, including decimal boundaries and malformed values. |
| Lint and typecheck | Passed | 0 each · ESLint and TypeScript completed without diagnostics. |
| Complete Vitest run | Passed with one skip | 0 · 37 passed, 0 failed, 1 skipped across five files in 33.75 s. The 10,001-entry scan took 1,187 ms after setup. |
| File symbolic link substitution | Skipped | Windows denied file-symlink creation. Directory junction substitution passed. |
| Native probe | Passed | 0 · Collision preserved both files. Exclusive move and undo preserved the digest. |
| Desktop regression suite | Passed | 0 · 8 passed, including rebuilding after cancellation and retaining settings on validation failure. |
| Electron smoke and `npm.cmd run smoke` rebuild | Passed | 0 · Six checks passed on each run. Canceling undo preserved the moved inventory. Confirmed undo restored all 13 file paths and hashes. |
| Physical disk exhaustion, power loss, manual native dialogs, downgrade and other platforms | Not run | Faults were injected and the driver scripted dialog responses. Earlier omitted history cannot be recovered. Older readers cannot process the new refusal record. |

The [before screenshot](screenshots/05-debug-before.png) and [after screenshot](screenshots/05-debug-after.png) show separate synthetic demos after cancellation. Codex prompt, selector and final-summary screenshots were unavailable. The prompt is preserved below and the model and effort sources are recorded above.

## Original Stage 5 prompt

```text
Continue FilePilot. Read AGENTS.md, docs/defects.md, the test matrix and actual test results.

Act as a senior debugging engineer.

Prioritize data-integrity and filesystem-safety defects, then functional and UI defects. For each genuine issue:

1. Reproduce it in an isolated synthetic fixture.
2. Record expected and actual behaviour, logs and relevant code references.
3. Trace the underlying cause, including state transitions, filesystem operations, IPC boundaries and journal entries where relevant.
4. Add or confirm a failing regression test.
5. Implement the smallest safe, maintainable fix.
6. Run the regression test and verify fixture file inventories and hashes before/after when relevant.
7. Run relevant existing tests to detect regressions.
8. Document the verified corrected behaviour and remaining limitations.

Investigate likely areas only where there is real evidence: rule precedence, collisions, stale previews, file locks, partial failure, duplicate grouping, journal recovery, undo conflicts and desktop rendering.

If no genuine defect was found, perform deeper exploratory tests, review edge cases and measure scan performance on synthetic fixtures. Do not deliberately break code, invent a defect or fabricate failing tests to create challenge evidence.

If data integrity cannot be demonstrated for a feature, disable the unsafe action and document why. Never force-delete, overwrite or modify real files during debugging.

Update docs/defects.md and create:
- docs/05-debugging-report.md
- evidence/05-debug.md
- real before-and-after execution logs

Run the complete validation suite and summarize actual outcomes. Stop after debugging and verification.
```
