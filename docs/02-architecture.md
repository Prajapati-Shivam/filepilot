# FilePilot · Stage 2 — Architecture

**Design target** — A Windows desktop app that helps a user file selected downloads without surrendering control of the folder. The first write target is a verified case-insensitive, internal NTFS volume. This proposal has no runtime results yet.

Start with the [requirements](01-understand.md). The [IPC contract](ipc-contracts.md) defines what the UI can request. [File safety](file-operation-safety.md) defines when the main process may act. The [delivery plan](implementation-plan.md) maps each acceptance criterion to verification.

## Trust boundaries

```mermaid
flowchart LR
    U[User] --> R[React renderer]
    R --> P[Isolated preload]
    P -->|Typed requests| M[Main process controller]
    M -->|Native picker and confirmation| U
    M --> W[Main process worker]
    W --> A[Windows file adapter]
    A --> F[One authorized root]
    W --> D[Pure rules and planning]
    W --> H[Node streaming hash]
    M --> J[Local settings and journal]
    W -->|Bounded results| M
    M -->|Sanitized views| P
    P --> R
```

- **Renderer.** React, TypeScript, Vite and Tailwind CSS with semantic controls. Render names as text. No Node integration, filesystem, raw IPC, remote pages, executable previews or shell. Keep context isolation, renderer sandbox and web security enabled. Fail startup on unsupported security settings.
- **Preload.** Expose a frozen, named API through contextBridge. Use a fixed channel for each method, pass plain data, strip events and unsubscribe on disposal. See [Electron security guidance](https://www.electronjs.org/docs/latest/tutorial/security).
- **Main.** Own the single application window, trusted dialogs, session grants, job registry, plan snapshots, journal and authorization decisions. Accept only the installed local UI and its own main frame. Serve packaged assets through a fixed manifest on a private app origin. Deny external navigation, child windows, webviews, permissions, unexpected protocols and network requests. Use bundled fonts and CSS. Keep a separate development configuration restricted to the exact loopback dev origin with synthetic data only.
- **Main-process worker thread.** Run bounded enumeration, native handle operations and Node crypto away from the window event loop. A narrow Windows adapter supplies handle-relative access and exclusive rename. Return an intent to the main controller and wait for its durable acknowledgment before mutation. A lost worker leaves outstanding intents for recovery. Only the controller writes the journal.
- **Pure modules.** Classifier, rule validation, duplicate grouping, planning and report formatting accept immutable records and an explicit clock. Zod validates all boundaries, including persisted records. Reuse these modules later in an opt-in report command that has no move interface.

Packaged Content Security Policy for the local UI

```text
default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'none'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'
```

## Data and lifetime

Use opaque random IDs. Keep OS handles, absolute paths, full digests and identity evidence in the privileged process. Serialize sizes and high-resolution timestamps as decimal strings for lossless interchange. Use UTC for user-visible event instants, localized only for display.

| Record | Essential fields | Lifetime and invariant |
| --- | --- | --- |
| RootGrant | rootId, canonical location, volume and directory IDs, owner window, generation, capabilities | Session only. Retire on replacement, navigation or close. No path from the UI grants access. |
| Inventory | scanId, rootId, revision, scanTime, completeness, files, skips, totals by category | Immutable. Count Other as inventory. Count excluded and in-progress entries only as skips. Track directories separately. |
| File | fileId, original leaf, extension, category, bytes, last-write time, creation time, volume and file IDs, flags, optional SHA-256 | Direct regular file. Other has metadata only. Uncertain records cannot become eligible. |
| Category | stable key, display label, extensions, optional destination | Fixed table below. Other has no destination. |
| Rule | ruleId, label, enabled, condition kind and value, destination leaf | Array order defines priority. One condition per rule. |
| DuplicateGroup | groupId, scanId, bytes per member, digest, member IDs, potential bytes | At least two stable supported members. Potential bytes equal size times excess member count. |
| Plan | planId, kind, rootId, scanId or history references, settings revision, createdAt, expiry, rows, consumed state | Main-owned snapshot. Each row holds rowId, before identity and digest if ready, source, target, parent expectation, reason and status. |
| MoveResult | operationId, rowId, outcome, reason code, observed identity, completion time | Outcomes include verified, conflict, skipped, failed, canceled and unresolved. Only verified counts as moved. |
| HistoryRecord | schema, sequence, batchId, operationId, optional reversedOperationId, root identity, relative endpoints, expected identity and hash, event, observation, time | Append-only events. Derive current state and undo eligibility by replay. Never persist a reusable authorization. |
| Settings | schema, revision, theme, rules, exclusions, report preference and optional approved scope reference | Versioned user-local JSON. Only a dedicated native opt-in flow can bind a scheduled root. |

## Analysis and decision flow

```mermaid
flowchart TD
    A[Select or generate demo] --> B{Validate root}
    B -->|Rejected| X[Explain and stop]
    B -->|Accepted| C[Bound direct entries and apply exclusions]
    C --> D[Classify and group by size]
    D --> E[Stream hashes of candidate groups]
    E --> F[Evaluate rules and check destinations]
    F --> G[Fingerprint remaining ready files]
    G --> H[Review dry run and select rows]
    H -->|Cancel| X
    H -->|Confirm| I[Revalidate and flush intent]
    I --> J[Exclusive move and verification]
    J --> K[Flush result and show history]
    K -->|Eligible undo| L[Preview reverse plan]
    L --> H
    I -->|Interrupted| M[Read-only reconciliation]
    J -->|Interrupted| M
    M --> K
```

1. Require a deliberate picker selection or demo creation, display scope and wait for Scan. Check root safety before enumeration. The demo uses a fresh private temporary directory and fixed manifest from [Stage 1](01-understand.md). Allow only this app-created directory as a narrowly scoped exception if Windows places temporary storage under app data. Never accept an arbitrary temporary path or reuse a previous demo.
2. Stream directory entries with a cap of 10,000 including directories. Inspect direct regular files only. Never descend for inventory. Only probe exact proposed child folders and target names for conflict checks. Treat an unreadable root as failure. Return partial results on limit or cancellation and disable planning from incomplete scans.
3. Check unsafe attributes, temporary suffixes including .part, .tmp and .crdownload, and user exclusions before content reads. Classify the last extension using case-insensitive matching. Apply exclusions to the entire leaf. Repeat safety checks on every reopen.
4. Group eligible files by exact length. Stream SHA-256 through Node crypto for groups of two or more, including zero bytes. Verify identity, size and change indicators before and after reading. Mark unstable or unreadable members uncertain. Recompute groups after dropping them. Never use a digest as permission to move. Fingerprint remaining ready singletons when producing a plan so later edits of equal length can invalidate approval. Explain the extra reads in progress.
5. Apply the first matching enabled rule, then the category default. Unknown and extensionless names stay metadata-only even under a broad rule. Validate a single child name, preserve the original leaf and mark every colliding row unavailable. Sort deterministically by Windows case-insensitive ordinal name then exact UTF-16 sequence.
6. Issue a single-use plan valid for ten minutes on a monotonic clock. Changing root, scan, rules or exclusions invalidates it immediately. Freeze confirmed rows before work starts. Recheck per file, record outcomes and invalidate the old inventory after any write. Use the same procedure for reverse plans.

### Initial category table

| Category | Extensions |
| --- | --- |
| Documents | pdf, txt, doc, docx, xls, xlsx, ppt, pptx, csv |
| Images | png, jpg, jpeg, gif, webp, bmp |
| Videos | mp4, mov, mkv, webm |
| Audio | mp3, wav, flac, m4a |
| Archives | zip, 7z, rar, tar, gz |
| Installers | exe, msi, msix |
| Other | Everything else |

### Rule semantics

Use a literal extension without its optional leading dot, a whole-leaf wildcard with only `*` and `?`, a minimum byte count or a minimum age in whole 24-hour days since last write. Both minima are inclusive. Use the captured scan time. A future timestamp never matches age. Match text with Windows ordinal case-insensitive comparisons, without rewriting names. Use bounded wildcard matching without regular expressions. Block separators and path syntax. Show the first matching rule label and explain shadowed rules in preview. Exclusions use the same extension and wildcard grammar. Highlight all-file patterns and show affected counts before approval.

### Responsiveness and persistence

Start with four metadata requests, two 1 MiB hash streams and one mutation at a time. Limit progress events to ten per second plus terminal events. Display bytes and counts when available. Stop queueing on cancellation, close read streams and finish accounting for an in-flight mutation. No automatic retries after uncertain writes. These are tuning proposals pending measurement.

Keep per-user state in a dedicated, access-restricted, non-roaming local app-data directory outside targets and installation. Validate its ancestors and refuse links. Write settings via a new sibling temporary file, sync and validate, then replace only the app's own settings under a single writer lock. Retain a validated previous revision. Quarantine invalid or future schemas without overwriting originals. Start with scheduling disabled and require review before applying defaults. Keep history and unresolved entries indefinitely in the MVP. Cap report snapshots at 30 by reusing only app-owned report slots. Never rotate user files or recovery records.

## Screen sketches and transitions

The following labels illustrate the Stage 1 fixture. Numbers are expected values.

```text
Dashboard     [Choose folder] [New demo]  Selected scope  [Scan]
              9 files · 43 B   Documents 13 B   Images 4 B   [All categories]
Results       [Search] [Category] [Skipped]  Progress  [Cancel]
              Name             Size   Category    Status              [Preview]
Preview       [ ] Source        → Destination      Why                 Status
              [x] notes.txt     → Work/notes.txt   notes*              Ready
               —  alpha.pdf     → Documents/...    Existing name       Conflict
              6 selected · 30 B     [Back] [Review selected moves]
Rules         [Add rule]  Priority  Condition  Folder  [Up] [Down] [Disable]
              [Exclusions] [Save and rescan]  Validation beside each field
Duplicates    1 pair · 4 B potential   [Expand members]   Advisory only
History       Batch · time · status   [Inspect interruption] [Preview undo]
Settings      Theme   Exclusions   Reports off   [Enable] [Disable] [Run report]
```

Start with empty guidance. Show missing or denied roots separately from empty results. Preserve filters during review. Keep conflicts visible and disabled. A native confirmation displays the exact approved paths, count and direction, with Cancel focused. Return focus to the triggering control after dismissal. Announce progress, partial completion and per-file failures with text, keyboard focus and live regions. Test both themes and narrow windows. Hide unavailable scheduling actions until Automate.

## Decision record

| Decision | Reason and cost |
| --- | --- |
| Electron with an isolated renderer | Shares TypeScript, React and Node expertise across the app. A browser-only UI complicates handle-level Windows checks and local recovery. Tauri is a viable smaller-runtime alternative with a second Rust toolchain. Electron adds packaging size and a security update obligation. |
| Append-only JSON Lines journal | One writer and small, inspectable events make sequential recovery straightforward. SQLite offers indexed history and transactions at the cost of storage integration. Reconsider for large histories. Neither spans a filesystem move and a database commit. |
| Size then streamed SHA-256 | Names miss renamed copies and can match unrelated files. Size filters avoid some reads. Hashing costs I/O and reports matching primary byte streams only. Never promise that deleting a copy is safe. |
| Windows handle adapter | Enables explicit no-replacement behavior and identity checks. Adds native packaging and platform tests. Keep unsupported environments read-only where safe inspection is possible, otherwise refuse the root. |
