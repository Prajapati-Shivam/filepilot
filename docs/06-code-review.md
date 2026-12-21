# Stage 6 — FilePilot release review

**Stage 6 decision.** The user approved R1–R6 after the read-only review at `61b5664`. All six fixes have regression coverage. This review does not authorize a release. R7–R11 remain open, including storage coverage and packaged validation.

## Approved changes and verification

| Finding | Change and observed behavior |
| --- | --- |
| R1 | [History storage](../src/main/history-store.ts) binds a checkpoint to the file identity, length and digest of the recorded prefix. Existing files reopen without creation. A missing, replaced or truncated active journal blocked new work. A missing checkpoint on versioned history also stopped writes. [Migration tests](../tests/journal.test.ts) retained legacy events and detected rollback to an earlier complete prefix. |
| R2 | [Main-process gating](../src/main/index.ts) blocks personal-folder commands while settings are unreadable, malformed or newer than supported. The [desktop test](../scripts/test-desktop.mjs) checked eight IPC calls in each case, disabled selection and preserved storage. A new demo uses independent settings. |
| R3 | [Recovery](../src/main/workspace.ts) checks the current exclusion list and supported category before inspecting either endpoint, including at acknowledgment. [Fault tests](../tests/04-faults.test.ts) observed zero adapter calls after adding an exclusion for both directions. The operation stayed pending. |
| R4 | The [Windows helper](../native/Windows.cs) verifies the local Temp tree and holds directory handles while creating fresh files exclusively. A [junction test](../tests/04-windows.test.ts) found no inventory changes. The [restart test](../scripts/smoke.mjs) confirmed that reselecting the demo retains its label. |
| R5 | The [journal](../src/main/journal.ts) persists the selection before work. Cancellation before and between moves survived replay. A row without a file intent shows as interrupted if the terminal outcome could not be written. Only real intents enter recovery. |
| R6 | Electron is pinned to 45.8.2. The app serves allowlisted local assets directly and retains its network restrictions. Tests confirmed isolation, denied navigation, location permission and window creation, plus the complete move and restart undo flow. The audit still reports one low-severity esbuild advisory. |

The [post-fix log](../evidence/logs/06-validation.txt) and [settings warning](../evidence/screenshots/06-settings-paused.png) document the results. See the [stage record](../evidence/06-review.md) for intermediate failures.

**Remaining limits.** A checkpoint detects loss relative to surviving state. Losing both files together can look like a first run. A valid legacy journal has no earlier checkpoint to compare during migration. The single writer can recover one complete event ahead of the checkpoint. Torn or inconsistent records remain blocked. This mechanism cannot authenticate changes by a privileged writer or make the filesystem operation and journal atomic. There is no automatic repair. The demo rejects custom temporary trees outside the verified per-user location.

## Original review at `c13b97d`

The original decision was to hold release. The findings below describe the pre-fix code and preserve the rationale for each change. The highest impact was a successful move whose history could not be replayed. None of the checks demonstrated an overwrite or loss of file contents.

I traced the main process, preload, renderer, Windows helper, tests and [safety contract](file-operation-safety.md). Line numbers refer to the reviewed commit. The [review log](../evidence/logs/06-review.txt) records actual results. The [in-memory probe](../evidence/logs/06-review-probe.txt) ran the TypeScript application logic with simulated storage, dialogs and helper calls. Its observations establish application decisions only. [Stage 5](../evidence/05-debug.md) supplies the previous NTFS and Electron results.

## High priority · release blockers

### R1 · Missing history can leave successful moves unrecoverable

**Verified in memory · AC-08, AC-09, AC-13.** [Journal](../src/main/journal.ts#L22) lines 22–36 and 55–68 treats a missing file as healthy and reopens it for each append. [Node append mode](https://nodejs.org/api/fs.html#file-system-flags) creates a missing file. [Startup checks](../src/main/index.ts#L64) lines 64–78 apply only during initialization.

After two events, the simulated journal disappeared. On restart the app accepted empty history. With the original writer still running, the next intent began a new file at sequence 3. The mock move reported success, then a new reader rejected the sequence. Lost pending records can also remove the block on further changes. The current [torn-tail test](../tests/journal.test.ts#L7) covers a different failure.

**Recommended fix.** Distinguish initial provisioning from an active store with durable journal identity and a verified checkpoint. Check continuity and file identity before authorizing each mutation, and refuse missing, replaced or truncated active history. Preserve damaged data and visibly mark incomplete history. Test restart and in-session loss, including the interval between intent and result. A failed check before intent must produce zero adapter mutations. Preserve existing valid histories during migration.

### R2 · Invalid saved settings silently remove exclusions

**Verified in memory · AC-04, AC-10, AC-14.** [Main](../src/main/index.ts#L24) lines 24–29, 79–89, 113–145 and 177–188 starts with empty rules and exclusions. A load failure sets `badSettings`, which blocks saving. Analysis and review continue with defaults. With schema 99, two rows were ready and one mock move proceeded after scripted confirmation. The user could approve a plan believing saved exclusions still apply.

**Recommended fix.** Separate first use from unreadable, invalid or newer preferences. Preserve the original, explain the condition and require explicit recovery before personal-folder reads or writes. Gate all relevant main-process commands, including inspection and undo. Verify malformed JSON, unsupported versions, read failures and a valid first run. Check for zero target reads when preferences are unavailable.

### R3 · Recovery reads files covered by current exclusions

**Verified in memory · AC-04, AC-08, AC-14.** [Main](../src/main/index.ts#L135) lines 135–141 passes settings to undo, while inspection and acknowledgment receive only a batch ID. [Workspace](../src/main/workspace.ts#L242) lines 242–269 hashes a single remaining endpoint and acknowledgment repeats the inspection. With a matching saved exclusion, the observed adapter calls were `original`, `probe` and `hash`. The file was classified as matching.

**Recommended fix.** Apply current exclusions and supported-type checks before inspecting either endpoint and again before recording reconciliation. Explain the restriction, keep the intent pending and allow deliberate reinspection later. Cover both directions, including an exclusion added after an earlier observation. Expect zero content reads and no automatic closure.

### R4 · Demo files are written before their location is validated

**Verified ordering in memory · AC-01, AC-12, AC-13.** [Demo generator](../src/main/demo.ts#L20) lines 20–28 compares the temporary path to the repository as text and creates the entire fixture. [Main](../src/main/index.ts#L31) lines 31–62 and 106–112 calls the native root check afterward. The probe counted 13 simulated file writes before the first root check rejected the location. A redirected or unsupported temp directory could receive unintended writes. No real redirected volume was tested.

**Recommended fix.** Verify a dedicated temporary parent and its separation from protected locations before creation. Create and pin a fresh child with the same non-following checks used for normal operations. Refuse an unsupported location before writing. Return the actual demo flag on reselection so [the renderer](../src/renderer/app.tsx#L115) lines 115–118 shows when example rules override preferences. Test rejection with zero writes and restart with a registered demo.

### R5 · Canceled and stopped rows disappear from batch history

**Verified in memory · AC-08, AC-15.** [Apply](../src/main/workspace.ts#L148) lines 148–165 adds unstarted rows only to the immediate response. [History](../src/main/journal.ts#L79) lines 79–95 can replay only recorded operations. Canceling after the first mock move returned `Moved, Canceled` and replay returned only `Moved`. The [existing test](../tests/04-faults.test.ts#L149) checks the immediate response and inventory. The Stage 5 refusal fix covers rows that reached preflight.

**Recommended fix.** Sync the selected batch before starting work. Record terminal no-change outcomes when possible, then derive interrupted or unstarted rows from selection and durable events after restart. Keep those rows out of recovery and undo. Test cancellation before the first row, between rows and after an unavailable journal. Preserve uncertainty if an intent lacks a result.

### R6 · The locked Electron runtime is out of support

**Verified dependency status · AC-14.** [Lockfile](../package-lock.json#L2188) lines 2188–2189 and 2241–2242 resolve Electron 41.10.7 and esbuild 0.27.7. The [Electron release schedule](https://releases.electronjs.org/schedule) lists August 24, 2026 as the end of support for 41. The [support policy](https://www.electronjs.org/docs/latest/tutorial/electron-timelines) covers the three latest stable majors. The full lockfile audit reported one high finding for Electron and one low finding for esbuild. Advisory applicability to each FilePilot feature was not established.

**Recommended fix.** Select a supported, patched Electron version, review breaking changes and refresh the lockfile deliberately. Review the lower-priority build-tool update separately. Repeat the audit and desktop checks, including preload isolation, permission denial, navigation, confirmation, move and restart undo. Avoid a forced blanket dependency update.

## Medium priority · scope and follow-up

| ID and evidence | Impact and recommendation | Release decision |
| --- | --- | --- |
| R7 · Protected roots and storage. [Main](../src/main/index.ts#L31) 31–78 uses environment paths, case folding and startup checks. [Native root](../native/Windows.cs#L109) 109–142 validates the actual chain. | **Potential risk.** Identity-based comparison against every protected known folder, redirected storage and continued app-state containment remain unproven. Add known-folder and handle identity checks. Verify redirected profiles, reparse ancestors and replacements on supported Windows systems. | Require evidence or exclude unverified configurations. No containment escape observed. |
| R8 · Work limits. [Journal](../src/main/journal.ts#L71) 71–95 rebuilds and scans intent lists for individual moves. [Workspace](../src/main/workspace.ts#L220) 220–241 performs sequential undo checks without a cancellation controller. [Renderer](../src/renderer/app.tsx#L125) 125–126, 177–194 renders all history. | **Code observation.** History computation can grow quadratically. Large undo previews lack progress and cancellation. Index reversal state, page results in main and add cancellable preflight. Measure a long history and large files before claiming responsiveness. | Follow-up. No latency threshold failure measured. |
| R9 · Preview and rule clarity. [Workspace](../src/main/workspace.ts#L228) 228–240 and [renderer](../src/renderer/app.tsx#L162) 162–168, 234–242. | **Code observation.** Undo shows the same leaf in both columns. The native dialog includes the child. Empty minimum days converts to zero, which can match most files. Show relative source and destination, preserve draft text, validate blank age and flag broad matches. Test keyboard review, long names and focus return. | Follow-up. Explicit native confirmation remains required. |
| R10 · Settings interrupted during save. [Main](../src/main/index.ts#L70) 70–89. | **Code observation.** An existing regular `settings.tmp` passes startup checks, then exclusive creation of that fixed name fails on each retry. Use unique verified siblings and preserve the last valid revision. Test interrupted save and restart. | Follow-up. No automatic cleanup of unknown files. |
| R11 · Packaging. [Scripts](../package.json#L4) 4–13, [helper path](../src/main/windows.ts#L9) 9–15 and [bundle](../scripts/bundle.mjs#L1) 1–3. | **Delivery gap.** The source build expects a sibling helper executable. No packaged artifact or packaged helper lookup was verified. Explicitly include the helper outside the archive and verify the installed path, contents, offline launch and undo. | Stage 7 release gate. No packaging attempted here. |

## Controls worth retaining

- **Electron and IPC.** [Main](../src/main/index.ts#L149) 149–169, 192–227 restricts the sender, frame, document, asset list, navigation and permissions. Sandbox and context isolation are enabled. [Preload](../src/preload/index.ts#L9) 9–28 exposes named operations and strips the event. This follows [Electron’s security guidance](https://www.electronjs.org/docs/latest/tutorial/security). Request schemas and a 100-row limit exist. Runtime response validation and bounded main-process pages remain gaps against the [IPC design](ipc-contracts.md).
- **Movement and undo.** [Selection](../src/main/workspace.ts#L138) 138–151 checks plan lifetime, ready IDs and pending work again after [Cancel-default confirmation](../src/main/index.ts#L91) 91–134. [Native code](../native/Windows.cs#L277) 277–312 checks the held source, digest, destination identity and old and new bindings. The [rename buffer](../native/Windows.cs#L176) 176–189 leaves replacement disabled, consistent with [Microsoft’s rename contract](https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/ntifs/ns-ntifs-_file_rename_information). Prior tests covered a late collision, lock, junction and occupied undo target.
- **Duplicates and privacy.** [Scan](../src/main/workspace.ts#L42) 42–86 limits candidates by supported category and size, then groups successful stable hashes. [Native enumeration and streaming](../native/Windows.cs#L165) 165–174, 240–261 cap entries at 10,000 and stream the primary contents. Duplicate groups are advisory. [Helper arguments](../src/main/windows.ts#L11) 11–22 contain local paths and operation metadata. Keep process diagnostics private. A limited pattern check of prior evidence text returned zero hits. It cannot establish complete privacy.

## Limits that remain in the MVP

- The journal and rename cannot commit atomically across power loss. Preserve ambiguous endpoints and require inspection. History cannot recover missing bytes or reconstruct earlier omitted records.
- Restrict support to verified local Windows x64 NTFS configurations. File IDs can be reused. Privileged changes, mapped writers and device behavior remain outside the tested guarantees. The previous Windows run skipped file-symlink creation for lack of privilege.
- A digest compares the primary byte stream at observation time. It does not compare every metadata field or alternate stream, or authorize deletion.
- Scripted dialogs and the earlier minimum-width and keyboard checks leave manual native confirmation, screen readers and complete accessibility unverified. Scheduling belongs to Stage 8.

See [Stage 6 evidence](../evidence/06-review.md) for commands, scope, pending decisions and the approval boundary.
