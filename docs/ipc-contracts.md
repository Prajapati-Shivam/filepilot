# Desktop IPC contract · v1

The renderer may ask the main process to select, analyze, plan and confirm. It cannot send an absolute path, supply a replacement filename, grant itself access, execute a program or choose an IPC channel. The controller owns the mapping from opaque IDs to real files. See [architecture](02-architecture.md) and [execution policy](file-operation-safety.md).

## Transport and trust

- Bind each method to a literal versioned channel under `filepilot:v1:`. Preload exposes only the methods below. Use invoke/handle for requests and a single filtered subscription for progress. No generic invoke, send, arbitrary listener, shell, raw event or Node object crosses the bridge.
- Before parsing any message, require the exact live application webContents, its current main frame, the expected document URL and the current session generation. Reject detached frames, subframes, other windows and navigations. Use exact URL parsing and an allowlist for the production app origin and entry path. Development has a distinct loopback allowlist. Deny by default. Follow [Electron sender validation](https://www.electronjs.org/docs/latest/tutorial/security).
- Apply strict Zod schemas in main to each request and response. Validate again in preload before exposing data. Reject unknown properties, wrong versions, non-plain objects, malformed strings and over-limit arrays. Restrict incoming requests to 64 KiB, validate counts before expanding nested structures and impose rate limits. One active user job and one modal at a time. Bound page reads and return busy on contention.
- Main mints unpredictable, opaque IDs bound to type, window, generation and parent record. IDs expire with their owner. A new selection retires previous scans and plans. A reload disconnects subscriptions and cancels new work. Finish accounting for an in-flight mutation even when the renderer disappears. No ID survives restart as authority.
- All requests use a version, requestId and method-specific body. Echo requestId and version. Replies contain either `ok=true` and typed data or `ok=false` and a safe error. Never return stack traces, raw OS errors, absolute paths, handles, content, full hashes or tokens belonging to other sessions. Display the selected root leaf and a short session label. Show the full location only in trusted native UI.

## Allowlist

Names are preload methods. Every ID below is required unless marked optional. Empty requests have an empty body. Lists use an opaque cursor and pages of up to 100 rows. Reject a cursor from a different query or session.

| Method | Accepted body | Returned data and main-process effect |
| --- | --- | --- |
| `chooseRoot` | Empty | Open the native directory picker, validate selection and return rootId, display label and supported capabilities. Cancel grants nothing. No enumeration. |
| `createDemo` | Empty | Confirm creation, generate a fresh bounded fixture in a private temporary directory and return a grant plus demo settings scoped to this session. Never accept paths or file contents. |
| `startScan` | rootId | Begin a read-only inventory, classification and duplicate check. Return jobId. Completion exposes scanId, completeness, counts and byte totals. |
| `readPage` | resource, ownerId, optional cursor, query, filter | Allowed resources are files, skips, duplicate groups, group members, plan rows and job outcomes. Return display records and next cursor. Scope the owner ID to that resource. |
| `makePlan` | rootId, scanId, revision | Require a complete current scan. Start read-only planning and fingerprinting. Return jobId. When done, expose planId, expiry, counts, bytes and reasons. |
| `reviewMoves` | planId, rowIds | Validate forward plan and request trusted confirmation for the exact selection. Return jobId only after approval. |
| `listHistory` | optional cursor | Return paged local batch summaries, status, display labels and batch IDs. No root access on resume. |
| `inspectBatch` | rootId, batchId, optional cursor | Match a reselected root and return read-only history details, reconciliation observations and eligibility. Give each observation a short-lived ID. |
| `acknowledgeRecovery` | rootId, observationId | Reinspect and request confirmation to record a fully reconciled observation. Cannot clear an ambiguous state, change a target or grant undo. |
| `makeUndoPlan` | rootId, batchId | Recheck verified operations for the bound root. Return jobId for a reverse plan with reasons per row. |
| `reviewUndo` | planId, rowIds | Require a reverse plan and new native approval. Use the same single-use execution path. |
| `getJob` | jobId | Current phase, counts, progress and terminal output references. Enables recovery from a missed progress event. |
| `cancelJob` | jobId | Idempotent stop request for owned work. Report stopping or already terminal. Await terminal result for actual outcomes. |
| `getSettings` | Empty | Current validated revision, theme, ordered rules, exclusions and read-only schedule status. |
| `saveSettings` | expectedRevision, theme, rules, exclusions | Validate and persist editable settings. Refuse stale revisions. Return new revision and invalidate plans. Schedule grants, storage paths and journal data are never editable here. |
| `onProgress` | Local callback only | Subscribe to validated events for owned jobs and return an unsubscribe function. Strip Electron event and sender before delivery. |

**Reserved for Automate.** Keep the following methods absent until Stage 8. `enableReports` accepts a current rootId and a fixed daily or weekly choice. Require a separate native opt-in showing the full scope and schedule. `disableReports` takes no arguments and revokes that grant. `runReport` accepts a current rootId and returns a report jobId. These methods never accept task commands, shell arguments, paths or move selections. Report jobs cannot issue an executable plan.

## Validation details

| Field | Rule |
| --- | --- |
| ID, revision, cursor | IDs are UUIDs. Revisions are nonnegative safe integers. Cursors are short server-issued tokens. Verify ownership and expected type on every lookup. |
| Search and filters | Up to 120 characters of literal text. Filter only by defined category or row state. No regex, path or SQL language. |
| Rules | At most 100, unique IDs and case-insensitively unique trimmed labels of 1–64 characters. Enabled is Boolean. One tagged condition and one child leaf per rule. Recheck every destination using [file safety](file-operation-safety.md). |
| Condition and exclusions | Supported extension, wildcard leaf up to 128 characters, nonnegative minimum bytes as a canonical decimal up to signed 64-bit maximum, or integer minimum days from 0 to 36,500. At most 100 exclusion patterns or extensions. Validate the complete settings payload against the request cap. |
| Theme | System, light or dark. No URLs or custom styles. |
| Plan selection | 1–100 distinct ready row IDs belonging to one current plan. Reject the entire invalid selection. Explain the batch limit before confirmation. For larger jobs require a fresh scan and plan per subsequent batch. |
| Progress | jobId, increasing sequence, phase, completed count, optional total, bytes processed and terminal status. Ignore stale sequence numbers. Limit updates to ten per second plus terminal delivery. |

## Confirmation and failure handling

1. Resolve all IDs in main. Require the correct plan kind, unchanged root and settings, safe capabilities, expiry, row readiness, job ownership and a healthy journal. Lock the plan against concurrent review. No renderer-provided approval flag exists.
2. Build trusted native review pages from the immutable snapshot. Show the full root, direction, count and exact relative pairs. Paginate to avoid truncation. A final Cancel-default dialog confirms the same list and count. Any cancellation, navigation, timeout or mismatch releases the lock without mutation and invalidates the review. No approval token returns to the renderer.
3. Recheck the binding and expiry after the dialog. Consume the plan before dispatch, serialize jobs and revalidate each file at execution. A retry with the same requestId and identical body receives its existing status. A changed body or another request for a consumed plan fails. After restart, consult history and require new authorization.
4. Return errors as code, safe display message, next action and optional owned rowId. Use `BAD_REQUEST`, `UNAUTHORIZED`, `UNSUPPORTED`, `BUSY`, `STALE`, `CONFLICT`, `DENIED`, `LOCKED`, `LIMIT`, `NO_SPACE`, `CANCELED`, `JOURNAL_UNAVAILABLE` or `RECOVERY_REQUIRED`. Never disclose whether an unauthorized path exists. Distinguish an empty result, a failed scan and a canceled partial scan.

### Contract examples for tests

| Request | Expected outcome |
| --- | --- |
| A scan with a user-supplied path added to a valid rootId | BAD_REQUEST before opening any file |
| An embedded frame supplies a valid ID | UNAUTHORIZED before data lookup |
| A renderer submits another plan's row, a duplicated row or a conflict | Reject the entire selection before confirmation |
| A saved rule changes while an older preview remains visible | STALE and no mutation |
| A valid selection is confirmed twice | At most one job. Return existing status or reject the replay |
| An existing target appears during native confirmation | Conflict at execution. Keep both original files |
| A window closes after the rename begins | Stop new rows. Account for the current row or reconcile the durable intent on restart |
