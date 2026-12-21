# Stage 4 — Test

**2026-12-21 · Starting commit `bcea785` · Windows x64 10.0.22631**

The goal was to measure FilePilot against the original acceptance criteria and preserve genuine failures for Debug. The user confirmed GPT-6.2 Sol with High reasoning, the recommended setup for analyzing file-operation edge cases and failures. No model or effort change was reported during the stage.

Codex used repository inspection, test edits, PowerShell, Git, the Windows C# compiler, Vitest and Playwright Electron. The [test plan](../docs/04-test-plan.md) maps all 16 acceptance IDs. The [defect register](../docs/defects.md) records repro steps, severity and expected behavior. The tests compare independently hashed synthetic fixtures. They run native NTFS checks with the standard Windows account because the sandbox cannot verify the temporary volume.

## Results

| Check | Status | Observed result |
| --- | --- | --- |
| Native compile, lint and typecheck | Passed | Each command exited 0. |
| Production build | Passed | Vite and the Electron bundle completed. Rollup reported the existing Zod annotation warnings. |
| Vitest with native NTFS cases enabled | Failed | 32 passed, 2 failed, 1 skipped, 35 total. A file symbolic link required Windows privileges unavailable to this session. Directory junction checks passed. |
| Native collision and undo probe | Passed | Three reported checks passed. |
| Electron fixture smoke | Passed | Five reported checks passed, including six moves and restart undo across all thirteen original paths and hashes. |
| Extended Electron checks | Failed | 6 passed, 1 failed, 0 skipped. The cancel flow preserved the fixture and exposed a stale action. |
| Coverage, actual power loss, full accessibility pass and other platforms | Not run | See the matrix and limits in the test plan. |

The recorded failures are invalid minimum-size input, a lost history entry for a denied preflight row and the stale action after canceled confirmation. No unexpected file loss or overwrite was observed in the tested scenarios. The 10,001-entry scan took 1,390 ms after fixture setup. No manual sorting baseline or coverage estimate was collected.

## Test harness and evidence

- Added [rule cases](../tests/04-rules.test.ts), [fault cases](../tests/04-faults.test.ts), [Windows integration cases](../tests/04-windows.test.ts), shared fixture helpers and an [extended desktop harness](../scripts/test-desktop.mjs).
- Used a small compiled fixture lock helper after a PowerShell child exited before acquiring the lock. Raised timeouts for the longer native scenarios after two exceeded Vitest’s default. The final reruns exercised the same assertions. Fixed test-only TypeScript types for expected inventory maps.
- Left the three failing product assertions active for Debug. The tested application source matches the Build commit.
- Captured the [canceled preview](screenshots/04-test-canceled-preview.png) and [dark settings with keyboard focus](screenshots/04-test-dark-settings.png). These are synthetic Electron screenshots. Codex selector, prompt and summary screenshots were unavailable. The prompt appears verbatim below.
- Saved [sanitized command results](logs/04-test.txt). The suggested local commit is `test: add filesystem safety and desktop workflow tests`.

## Original Stage 4 prompt

```text
Continue FilePilot. Read AGENTS.md, requirements, safety design and existing implementation.

Act as an independent QA automation engineer. This is the Test stage.

Create a test matrix mapped to original acceptance criteria. Use Vitest for unit/integration tests, temporary synthetic directories for filesystem tests, and Playwright Electron smoke tests if supported.

Test at least the following:

Classification and rules:
- Known, unknown, uppercase and extensionless filenames
- Multiple dots, Unicode, empty files and supported date/size boundaries
- Rule precedence, invalid patterns, excluded files, rejected destinations

Folder scanning:
- Empty or inaccessible folders, large file counts and cancellation
- Hidden/system/in-progress files and unreadable files
- Symlinks/junctions, paths outside root, nested folders and Windows case distinctions where supported

Organization and safety:
- Dry-run does not modify files or directories
- Selected files only, valid category destinations and identical content before/after a move
- Existing destination and case-insensitive collision: no overwrite
- Stale preview when a source changes, disappears or becomes a link
- Attempted traversal, invalid IPC arguments and unauthorized roots
- Locked files, permission denied, disk-full or copy failure using safe fault injection
- Interrupted operations, journal write failure and restart recovery
- Partial batch failure, duplicate apply requests and cancellation
- Undo success, undo conflicts, changed destination and missing files
- No unexpected file loss or overwrite; compare fixture inventories and file hashes

Duplicates:
- Identical bytes with different names
- Same size but different content
- Empty identical files
- Large streamed files and a file changed during hashing
- Duplicate report does not delete or move files

UI:
- Folder selection, scan progress, preview, confirmation, history, rules and duplicate screen
- Errors, keyboard access, light/dark readability and viewport resizing

Create all test folders in disposable temporary locations and assert safe containment. Never use real personal files. Simulate platform failures only via controlled fixtures or mocks. Report OS-specific tests not run rather than claiming cross-platform support.

Actually execute lint, typecheck, unit/integration tests, desktop smoke tests when available and production build. Capture real results and relevant timing measurements on a reproducible fixture if useful.

Record genuine failures in docs/defects.md with reproduction steps, expected vs actual behavior, severity and supporting logs. Do not weaken tests or hide failures; defer product bug fixes to Debug unless required to run the harness.

Create:
- docs/04-test-plan.md
- docs/defects.md
- evidence/04-test.md
- sanitized test logs and screenshots/traces if available

Finish with actual pass/fail/skip counts and coverage if measured, platform limitations and identified defects.
```
