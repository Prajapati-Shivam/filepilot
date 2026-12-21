# Stage 4 — Test plan and results

Use the original [acceptance criteria and fixture](01-understand.md) and the [file-operation safety design](file-operation-safety.md). This matrix records observed coverage at Build commit `bcea785`. See the [defect register](defects.md) for current status and [Stage 5](05-debugging-report.md) for verification.

## Run the checks

Run from a Windows x64 checkout with locked dependencies installed. Native and Electron checks use a standard Windows user account and a local NTFS temporary directory.

```powershell
npm.cmd run native
npm.cmd run lint
npm.cmd run typecheck
$env:FILEPILOT_NATIVE_TESTS = '1'
npm.cmd test -- --reporter=verbose
Remove-Item Env:FILEPILOT_NATIVE_TESTS
npm.cmd run build
node scripts/probe.mjs
node scripts/smoke.mjs
node scripts/test-desktop.mjs
```

Run each command even if a previous command reports a test failure. Unset the native-test variable when running on an unsupported platform. The desktop scripts use the built renderer and main bundle. Before rerunning either desktop script, close other FilePilot test sessions.

The tests use the thirteen-file demo, an independent fixture with 10,001 direct entries, files with two different 8 MiB content patterns, and smaller per-case directories. The test helper compares relative paths and streamed SHA-256 digests, includes directories in target snapshots and records links without following them. Outside-target sentinels are synthetic siblings inside the same temporary tree. The lock helper opens only the generated fixture file and releases it when the test closes its input. UI tests use isolated app storage and supply controlled responses to native dialogs.

## Acceptance matrix

| Criterion | Observed result | Verification and evidence |
| --- | --- | --- |
| AC-01 · Root selection | Partial | Electron verified idle startup, canceled picker and rejected app-storage scope. Native cases rejected a volume root and a junction root. Whole-profile shell selection, actual external devices and network paths were not tested. |
| AC-02 · Inventory | Passed | The demo produced nine inventoried entries and 43 bytes. Tested search, categories, skipped reasons, empty scan, inaccessible-root error through fault injection, a vanished real root and an unlisted nested file. |
| AC-03 · Classification | Passed | Vitest classified nine names across all categories, including uppercase, Unicode, multiple dots and extensionless names. The demo includes metadata-only Other. |
| AC-04 · Rules and exclusions | Failed | Priority, disabled rules, inclusive size and age bounds, wildcard matching, unknown types, exclusions and invalid destinations passed. A nonnumeric minimum size threw an exception. See FP-04-01. |
| AC-05 · Dry run | Passed for file safety | Repeated plans and canceled confirmation preserved paths, directories and hashes. Existing and late case variants preserved both files. Cancellation left a stale control in the renderer. See FP-04-03. |
| AC-06 · Confirmed moves | Passed | Six of seven ready demo rows moved after scripted confirmation. Invalid, empty, duplicate and stale selections were rejected. A replayed plan performed no additional moves. Real NTFS mixed results included changed, missing and colliding files while an independent row succeeded. |
| AC-07 · Duplicates | Passed in tested cases | Equal, empty and large pairs grouped by contents. Different equal-length data stayed separate. A real sharing violation and an injected changed-file response excluded unstable candidates. Independent before/after inventory matched. |
| AC-08 · Partial results and recovery | Failed | Pending-intent replay, torn-tail handling, result-append failure, and ambiguity with both endpoints present preserved data. A denied preflight row disappeared from durable history. See FP-04-02. |
| AC-09 · Undo | Passed | The demo restart and undo restored all 13 original paths and hashes. An independent NTFS fixture showed distinct occupied, changed and missing states, then restored an unrelated eligible row. |
| AC-10 · Preferences | Passed for available settings | Electron saved and reloaded rule, exclusion and dark appearance across restart. Scheduling controls belong to AC-11. |
| AC-11 · Scheduled reports | Not run | Scheduled reports are assigned to Automate. |
| AC-12 · Demo isolation | Passed | Two test-generated demos had independent locations, equivalent initial manifests and unchanged contents in the first demo. |
| AC-13 · Integrity and containment | Partial | Hash inventories matched expected states after cancellation, pre-intent failure, collision, stale paths, partial apply and undo. A substituted junction left the synthetic outside sentinel unchanged. Windows denied creation of a file symbolic link, so that case was skipped. |
| AC-14 · Privacy and least privilege | Partial | The renderer emitted no HTTP(S) requests during the tested demo scan and duplicate review. The app ran in a standard-user session. Process-level network monitoring and ACL review remain unverified. |
| AC-15 · Limits and cancellation | Passed in tested cases | The 10,001-entry fixture capped at 10,000 and could not preview. Real cancellation and a waiting-adapter simulation both returned incomplete scans. During the simulated batch, cancellation after the first move preserved the unstarted row. |
| AC-16 · Accessibility | Partial | Keyboard Tab reached the rule name with a visible outline. Dark settings fit the minimum window width and the light desktop passed the scripted workflow. Native dialogs were controlled by the driver. A full keyboard-only native confirmation and screen-reader pass were not run. |

Fault injection models permissions, a changed read, a rename followed by an unavailable journal result and ENOSPC before intent. No copy stage exists in the Windows rename path, so no copy-failure test applies. Actual drive exhaustion, power loss, OS privilege changes and non-Windows filesystems were not exercised.

The final 10,001-entry trial took **1,390 ms** for the scan after fixture setup. Earlier engineering runs measured 1,294 ms and 3,373 ms under varying concurrent load. These timings describe local observations. No manual-sorting baseline or coverage percentage was measured.

See the [command log](../evidence/logs/04-test.txt), [dark settings screenshot](../evidence/screenshots/04-test-dark-settings.png) and [canceled preview screenshot](../evidence/screenshots/04-test-canceled-preview.png).
