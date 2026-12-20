# Build sequence and decision gates

**Recommendation — GO for a synthetic, read-only Build start. NO-GO for enabling Apply or Undo until the Windows safety checks below pass.** This is a design judgment. No runtime capability has been demonstrated.

Use the [Stage 1 manifest and criteria](01-understand.md), [architecture](02-architecture.md), [IPC contract](ipc-contracts.md) and [safety procedure](file-operation-safety.md) together. Maintain a single reviewed change set per small milestone. Record real commands and failures in Build evidence. Stop after each lifecycle stage.

## Stage 3 milestones

| Step | Deliverable | Exit condition |
| --- | --- | --- |
| A1 · Desktop shell | Electron window, isolated preload, React, TypeScript, Vite, Tailwind, Zod and accessible navigation | Launch offline as an ordinary user. Block external navigation, unknown senders and unexpected IPC fields. Demonstrate keyboard focus and a safe empty state. |
| A2 · Windows capability check | Probe the narrow native adapter on a disposable NTFS fixture before committing to its packaging | Demonstrate verified handle ancestry, read-only enumeration and non-following access. Prove exclusive rename in an isolated adapter test only. Record unsupported cases. Missing proof keeps the affected capability disabled. |
| B1 · Scope and demo | Picker, grants, fresh demo generator and synthetic fixture inventory checker | Cancel leaves the app idle. Reject unsupported roots. Two demos are independent and neither touches the source tree or personal content. |
| B2 · Dashboard | Direct enumeration, metadata, category totals, search, filters, progress, limits and cancellation | Reproduce nine inventory entries and 43 bytes. Nested files remain unlisted. A partial or denied scan cannot produce an actionable plan. |
| C1 · Rules | Ordered conditions, exclusions, strict child names and versioned local preferences | Reordering rules changes the notes destination. Exclusions win. Reject invalid inputs without corrupting prior preferences. |
| C2 · Preview | Fingerprint ready files, check collisions, display reasons and bind selection to a one-use plan | Expect seven ready, one conflict and three skips. Repeated previews leave the entire fixture unchanged. Cancel and stale requests write nothing. |
| D1 · Journal and recovery | Single writer, synced intents and results, restart replay and read-only reconciliation | Simulate interruption at each boundary. No automatic retry, cleanup or fabricated success. Demonstrate failure before a target write when intent cannot be synced. |
| D2 · Apply and undo | Gate execution through native confirmation, exclusive rename, verification and reverse plans | Pass the write checklist below on synthetic data. Six selected moves account for 30 bytes. Restart and undo restore all 13 original file paths and hashes. |
| E · Duplicates | Reuse streaming fingerprint code for size groups before planning, advisory results and potential savings | One four-byte pair in the fixture. Exclude the equal-sized nonmatch and unstable reads. No mutation from duplicate review. |
| F · Integration | Integrate the full scan order, history, settings, light and dark themes, error states and documentation | Run the interactive journey end to end. Verify keyboard use, progress, cancellation and persistence. Record limitations and supported commands in README and AGENTS. |

Start the reusable hashing component at C2 so safety never depends on the duplicate screen. D2 tests run in a disposable harness before enabling the interactive command. Repeat the entire fixture journey after E. Keep scheduling unavailable in Build. When scripts exist, run applicable lint, typecheck, Vitest and production build checks after each milestone. Use Playwright Electron smoke tests where supported. Do not invent passing script names or results.

## Verification matrix for Build and Test

Every case below is **planned**. Use Vitest for pure functions and temporary filesystem integration, a standard-user Windows runner for native semantics, fault injection at the adapter and journal boundaries, and Playwright Electron for user interaction when supported. Record each unsupported platform case explicitly.

| Criterion | Milestone | Verification and expected observation |
| --- | --- | --- |
| AC-01 | A2, B1 | Picker cancel and invalid roots, mapped drive, whole profile, junction, reparse ancestor and replaced root. No unauthorized traversal. |
| AC-02 | B2 | Empty, denied and mixed roots, direct and nested sentinels, filters, category sums and skipped reasons. Verify against the manifest. |
| AC-03 | B2 | Uppercase, multiple dots, Unicode, unknown and extensionless entries. Preserve names and classify by final extension. |
| AC-04 | C1 | Conflicting rules, disabled rule, exact byte and age boundaries with a frozen clock, exclusions, bad patterns, reserved devices, traversal and wildcard limits. |
| AC-05 | C2 | Compare file paths, directories and hashes across repeated previews, changed preferences and cancellation. Detect planned and existing case collisions. |
| AC-06 | D2 | None, subset, duplicate apply, late target, stale same-size source, partial failure and cancellation. Only approved verified rows move. |
| AC-07 | E | Empty twins, large streams, differently named identical bytes, equal lengths with different bytes and edits during hashing. Check membership and potential bytes. |
| AC-08 | D1, D2 | Fail writes and sync, simulate disk full, terminate at directory and move boundaries, restart with torn journal. Check every recovery-table outcome. |
| AC-09 | D2 | Successful undo after restart, changed destination, reused original name, missing file, replaced parent, interrupted undo and replay. No replacement. |
| AC-10 | C1, F | Reload rules, exclusions and themes. Feed malformed and newer settings. Require safe defaults without implicit authorization. Test scheduling preference in Automate. |
| AC-11 | Automate | Opt in, repeat, overlap, disable and simulate a missing root. Compare timestamp-independent results and the entire source inventory. |
| AC-12 | B1, F | Generate twice. Check isolated locations and expected counts. Validate temporary containment before any cleanup. |
| AC-13 | A2, D2 | Inject links, multiple hard links, case variants, swaps, locks and access denial. Verify outside sentinels, identity, bytes and hashes after every success and failure. |
| AC-14 | A1, F | Run offline, observe denied network and navigation attempts, inspect logs and app storage and reject malicious IPC from frames. No elevation or execution of inspected files. |
| AC-15 | B2, E | Exercise 10,000 and 10,001 entries, bounded streams, progress ordering, read cancellation and stop between moves. Verify incomplete scans block planning. |
| AC-16 | A1, F | Keyboard-only picker to history, modal focus restoration, status announcements, resizing and both themes. Review truncation of long names and confirmation details. |

Compare relative paths and per-file hashes against an independent baseline, preserving duplicate multiplicity. Keep outside sentinels in the test-owned temporary tree beyond the selected subfolder. Run crash and fault tests only in that harness. Measure benefit using matched trials from Stage 1. Record actual times and defects in Test and reproduce verified failures in Debug.

## Deployment and automation boundaries

- **Review.** Trace Electron configuration, IPC, the native boundary, races, journal failure, recovery, privacy and packaged contents. Present findings before product fixes. Unverified safety claims block release.
- **Deploy.** Target a Windows x64 portable build with electron-builder and locked dependencies. Rebuild or supply the matching Windows native binding, unpack native modules outside the app archive and test loading from the packaged app. Include only required assets and runtime dependencies. Exclude logs, fixtures, personal data and secrets. Verify app-data separation, clean-checkout build, offline packaged launch and the full demo including undo. Record checksum, signing status and tested OS. Seek approval before tagging, publishing or uploading.
- **Automate.** Use a least-privilege Windows CI job for clean dependency installation, lint, types, tests, smoke checks and build. Keep release packaging manual or explicitly approved. The report command reuses analysis and rules, with a single-instance lock shared with desktop jobs. Read a separately authorized user-local scope, validate the root every run and fail closed on missing or changed identity. Compare settings revision and report counts, proposed rows, conflicts, skips and duplicate groups. Write only to protected report storage. No move API, elevation or shell interpolation.
- **Scheduling.** Default off. Show the exact scope, frequency and destination before opt-in. Use a fixed executable and validated arguments under the current user. Disable by revoking the stored grant first, then disabling or removing the specific task and verifying its status. A leftover task without a grant must exit safely. Never register or start a task on the user's computer without explicit approval. Test the manual report command on synthetic data first.

## Go/no-go checklist

### Ready to begin Build

- [x] Requirements, trust boundaries, constrained root scope and failure policy are documented.
- [x] A reproducible synthetic inventory and expected outcomes exist on paper.
- [x] All 16 criteria have a milestone and verification method.
- [x] Read-only milestones can proceed independently of write support.

### Required before enabling writes

- [ ] On target Windows, prove the binding can pin parents, reject links, detect replacements, verify volume and file IDs and safely handle a locked source.
- [ ] Demonstrate a destination appearing at the last moment cannot be replaced, including case variants. Verify the rename actually targets the held directory.
- [ ] Confirm stale, replayed, unapproved, altered and canceled selections never start a new mutation.
- [ ] Prove durable intent precedes each mutation. Inject flush failure, disk exhaustion and interruption. Reconcile without destructive cleanup or false success.
- [ ] Demonstrate approved moves and undo with complete before/after hashes, protected sentinels, no unexpected loss and no overwrites.

If any write gate fails, retain only verified read-only capabilities and report the blocker. Do not substitute a weaker move primitive or declare the full MVP ready.
