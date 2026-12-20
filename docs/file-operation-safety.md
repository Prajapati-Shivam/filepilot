# File operation safety and recovery

**Safety contract** — A user approves specific files at specific destinations. If FilePilot cannot establish that the approved operation is still safe, it skips the row or stops the batch. A path string, a hash match or a prior journal entry alone never authorizes a write.

This is a design for [AC-01 through AC-15](01-understand.md). Verification belongs to [Build and Test](implementation-plan.md). All filesystem experiments must use disposable synthetic roots.

## 1. Authorize the root and constrain names

- Accept only a main-process native picker result or a newly generated demo. Check the volume and each path component before listing the directory. Require an internal, locally attached NTFS volume with verified case-insensitive directories and supported handle operations. Check bus and hot-plug information as well as drive type. Reject ambiguous or external devices even when reported as fixed.
- Refuse UNC, mapped or substituted drives, device namespaces, alternate streams, volume roots, a complete user profile, Windows and program directories, application data, and an ancestor exposing protected locations. Resolve protected locations through OS known folders and identity. A normal Downloads subfolder is in scope only when selected. The sole temporary exception is the constrained synthetic demo in [the architecture](02-architecture.md).
- Start from the validated volume, open components individually relative to held directory handles without traversing reparse points, and verify type, attributes, final location and volume/file ID at each step. Keep the approved chain stable during sensitive work with handles denying delete sharing. If handle-relative enumeration, non-following opens or stable checks cannot be provided, refuse the operation. Never use a string prefix as proof of ancestry.
- Deny links, junctions, mount points, other reparse tags, offline placeholders, hidden/system entries, app state, nonregular files and multiple hard links. Skip unreadable, locked, excluded, transient or changing files. Do not hydrate a cloud file. Never execute, load previews from, or change permissions on inspected files. Recheck before reading and writing.
- Forward sources are direct files. Forward targets are one child directory and the exact original leaf. Undo is the only reverse direction. No general nested paths. Validate all components including stored history before use. Reject empty names, dot segments, separators, control and bidirectional override characters, colons, wildcards, Windows-invalid characters, trailing dots or spaces, ambiguous aliases and unsupported lengths. Reject reserved stems even with extensions, including CON, PRN, AUX, NUL, COM1–9, LPT1–9 and superscript variants. See [Windows naming rules](https://learn.microsoft.com/en-us/windows/win32/fileio/naming-a-file).
- For new rule folders accept 1–64 ASCII letters, digits, spaces, hyphens and underscores, beginning with a letter or digit. Validate original Unicode filenames separately and preserve their spelling. Compare components case-insensitively using Windows ordinal rules. Treat short-name aliases, existing files, directories, case variants, ambiguous probes and all duplicate planned targets as blocking conflicts. A missing parent differs from access denied. Never silently suffix a name.

Use [Windows file IDs](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_id_info) together with volume identity, directory ancestry, creation and last-write times, attributes, link count, byte length and stable SHA-256 of the primary stream. IDs may be reused over time. Check the current file against its recorded fingerprint on every operation. Content equality alone cannot establish identity.

## 2. Choose the move primitive

| Candidate | Safety assessment |
| --- | --- |
| Check existence then Node rename | Reject. The target can appear between calls and [Node rename](https://nodejs.org/api/fs.html#fsrenameoldpath-newpath-callback) may replace it. |
| Exclusive copy then path unlink | Reject for MVP. [COPYFILE_EXCL](https://nodejs.org/api/fs.html#fscopyfilesrc-dest-mode-callback) can refuse an existing target, but copying can fail partway. A later source unlink can target a replacement. Byte copies may lose streams and metadata. |
| Hard link then unlink | Reject. Both names temporarily refer to one file. A crash can leave aliases and a path-based removal has the same source identity problem. |
| Same-volume rename of an open source with replacement disabled | Preferred Windows path. The OS must create the destination name exclusively in the rename itself. There is no placeholder, separate copy or subsequent unlink. Requires a tested native adapter. |

**Adapter boundary.** Use a narrow Windows Node-API binding in the main-process worker. Validate component opens and exclusive directory creation relative to held parents using [NtCreateFile](https://learn.microsoft.com/en-us/windows/win32/api/winternl/nf-winternl-ntcreatefile) semantics. Bind the rename to the same verified source handle and held target directory, with one target leaf. Validate [SetFileInformationByHandle](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-setfileinformationbyhandle) with [FileRenameInfo and ReplaceIfExists set to FALSE](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_rename_info) against the target Windows build. Test [directory-relative rename behavior](https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/ntifs/ns-ntifs-_file_rename_information) explicitly. If the binding or OS cannot honor the directory handle or no-replacement flag, disable Apply and Undo. Never retry with a path-only fallback.

Require read and rename rights for the selected source, denying concurrent write and delete sharing during verification and rename. Use compatible sharing on directory handles. Treat [sharing violations](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-createfilew) as skips. Do not request elevation. Handle pinning reduces races. It cannot guarantee protection against malicious privileged changes, every driver, mapped writers, power loss or future edits. Scope support to tested behavior.

## 3. Record approved work before changing files

A per-user single writer coordinates desktop and report processes. Block concurrent mutations and root or settings changes during confirmation and execution. The main controller binds the selection to the [single-use IPC plan](ipc-contracts.md). Use an append-only, versioned JSON Lines journal in private local app storage. Each event carries a sequence number, unique ID, batch and operation IDs, direction, root identity, validated relative endpoints, expected fingerprint, phase, UTC time and observed result when available. Include record length and checksum of a canonical payload for corruption detection. Checksums cannot authenticate a malicious local writer.

Write each complete event with a newline, handle short writes, then await [filehandle.sync](https://nodejs.org/api/fs.html#filehandlesync) before acknowledging it. Verify creation and reopen of a new journal before the first batch. Never silently replace a missing journal previously recorded as active. Disk or hardware behavior can still defeat flushes. There is no transaction across the journal and the target volume.

1. **Begin.** Acquire the writer lock. Check journal health, root generation, current rules and exclusions, completeness, plan lifetime, exact ready row IDs and native confirmation. Consume the plan once. Append and sync the batch selection. A failure here changes no target.
2. **Prepare each row.** Reopen and pin the authorized chain and source. Recheck all constraints and hash the held source again. Match the preview fingerprint. A missing, locked, changed or replaced source is skipped. Verify expected destination parent identity or continued absence. A newly appeared parent requires review unless this batch created and recorded that exact directory.
3. **Create a required folder only after approval.** Flush a separate directory intent. Recheck the root, then exclusively create the single child relative to its held root. Refuse an existing name. Reopen without following links, confirm the returned identity and sync a directory result. Reuse only that identity for later rows. Leave an empty folder in place if subsequent work fails.
4. **Commit one move.** Flush a move intent with both verified parent IDs and the source fingerprint. Immediately recheck the held chain, source identity, metadata, exclusions, cancellation and target absence. Execute the exclusive rename once. A late collision must fail in the OS. No preflight grants permission to overwrite.
5. **Verify and account.** Check the new binding against the held file ID, bytes and hash, and verify the previous binding is absent. Save the actual post-move fingerprint, including any changed metadata. Append and sync a verified result before reporting success. Record definite no-change failures separately. If any observation is ambiguous or the result cannot be flushed, stop, show unresolved work and preserve all copies.
6. **Finish.** Process only independent safe rows after a known per-file skip or conflict. Stop on root changes, storage exhaustion, lost worker or journal failures. On cancellation finish accounting for a started rename and mark unstarted work canceled. Sync a completion or interruption summary. Derive counts from durable row outcomes. Never roll back unrelated successful moves automatically.

A pending intent with a confirmed pre-mutation cancellation must receive a durable no-change result. Never report success solely because the native call returned success. If a failed call leaves unexpected state, use recovery.

## 4. Restart and interrupted sessions

Replay the journal before enabling mutations. Validate schema, lengths, checksums, sequence and legal transitions. Preserve a torn tail or inconsistent record verbatim. Show the verified prefix as incomplete and disable writes until the journal is safely repaired. Never truncate, guess missing entries or reissue an intent. A missing batch summary alone does not invalidate verified rows.

Display interrupted work without reading a previously used root automatically. Require explicit reselection and matching root identity before a read-only reconciliation. Compare both recorded endpoints relative to their verified parents. Record a reconciliation observation only if the journal is healthy. Apply the same table to undo, swapping endpoints.

| Observation after pending intent | Report and next action |
| --- | --- |
| Expected source only, destination definitely absent | No observed move. Close as unchanged after review. A new plan is required for a retry. |
| Source absent, matching destination only | Consistent with a move. Present for explicit acknowledgment. Preserve as recovered evidence, without silently promoting to verified success or automatic undo. |
| Both present, even if equal | Conflict. Keep both. Never infer which is disposable. |
| Neither present, unexpected identity, different parent, unreadable path or root unavailable | Unresolved. Preserve remaining data, show the reason and offer reinspection after the user restores access. |
| Directory intent without a result | Report existence or absence. Preserve the folder. Never adopt or remove it automatically. |

Block further changes to a root with unresolved work. An explicit acknowledgment may close a fully reconciled observation as reviewed, with its original uncertain status retained. Ambiguous states remain blocked. Do not make journal repair a destructive startup action.

## 5. Eligible undo

Only a verified forward operation with no successful reversal or unresolved attempt can enter an undo preview. Require the same authorized root, original child identity, unchanged destination identity and content, a still-supported file, applicable exclusions and an unequivocally free original path. Ignore changes to rule destinations when computing the reverse path. Use only the recorded original name. Refuse changed, missing, occupied, unsafe or locked entries with individual reasons.

Show the reverse selection and obtain new native confirmation. Repeat the same journal, revalidation, exclusive rename and verification sequence, linking each result to its original operation. Mark a row undone only after its reverse result is synced. A repeated undo cannot act twice. Leave empty folders alone. History explains decisions and recovery options. It cannot restore missing bytes or serve as a backup.
