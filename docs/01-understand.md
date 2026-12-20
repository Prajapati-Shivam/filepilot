# FilePilot · Stage 1 — Understand

**A cleaner Downloads folder, without losing control of your files.**

## Problem and intended users

The project owner repeatedly sorts a mixed Downloads folder. Each file requires a decision about where it belongs, whether a copy already exists and whether a move is safe. A misleading duplicate suggestion or an unexpected replacement can cost more than the time saved.

The primary user is a Windows user who collects documents, screenshots, media, archives and installers in one folder. A second use case is someone who repeatedly sorts a subset, such as invoices, and wants consistent rules while leaving other files alone. These are target use cases inferred from the brief. No interviews, usage data or timing baseline are available.

**Product goal.** Give the user one reviewable batch of suggestions, an explanation for each decision and a way to recover eligible moves. Evaluate how many individual filing actions the batch replaces while checking that every original file is accounted for.

## User journey

1. Choose a local folder or create a disposable demo. Confirm the displayed scope before scanning. Canceling the picker leaves the app idle.
2. Check the inventory, category sizes and skipped entries. Inspect exact duplicate groups separately. Matching files may have different names.
3. Exclude files to leave alone, optionally order filing rules and preview again. Review each proposed destination, reason and conflict. Deselect unwanted moves.
4. Confirm the selected count and destinations. See which moves succeeded, failed or were skipped. A changed file needs a fresh review.
5. Reopen history to undo eligible moves or inspect interrupted work. Optionally enable a local recurring report and later disable it. Applying suggestions always requires a fresh interactive review.

## MVP requirements and acceptance criteria

The Windows-first Electron app must work locally without an account or hosted service. The criteria below describe release expectations. They have not been run. Scheduled reports belong to the full MVP and are delivered in Automate, after the interactive app.

### Functional requirements

| ID | User need | Observable acceptance criterion |
| --- | --- | --- |
| AC-01 | Choose the scope | No scan starts before selection or explicit demo creation. Refuse a drive root, whole profile, system or app-data folder, network share, external drive or unsafe link. Canceling selection reads no target files. |
| AC-02 | Know what is present | Show the root, direct file counts and byte totals by category, with separate skipped entries and reasons. Search and filter results. The fixture below yields nine inventory entries totaling 43 bytes. No nested file appears. |
| AC-03 | Understand classification | Match the final extension case-insensitively. Show Documents, Images, Videos, Audio, Archives, Installers and Other. An uppercase PDF is a document. Unknown and extensionless regular files appear as Other with metadata only under the proposed default. |
| AC-04 | Control rules and exclusions | Save and reload exclusions and ordered rules for extension, filename pattern, size and age. Exclusions win, then the first matching enabled rule, then the category default. Reordering overlapping rules changes the stated reason and destination. Invalid patterns and unsafe destinations cannot be applied. |
| AC-05 | Review without side effects | Display each source, proposed destination when eligible, reason and status. Existing and planned case-insensitive collisions are conflicts. Scanning, editing rules, previewing twice and canceling leave all target paths and contents unchanged, including absent destination folders. |
| AC-06 | Approve just the intended moves | Require an explicit confirmation for the current selection. With zero selected, move nothing. Applying the fixture selection moves exactly six files into authorized child folders with unchanged names and byte contents. An already applied request produces no additional moves. |
| AC-07 | Trust duplicate suggestions | Group supported candidates by size, then compare streaming SHA-256 hashes. Report only stable matches, group members and potential savings. Two identical four-byte files and one different four-byte file produce one pair and four potentially reclaimable bytes. No duplicate action is automatic. |
| AC-08 | Understand partial results | Persist batch and per-file outcomes locally. Record intent before a move. After an interruption and restart, identify unresolved entries, show what needs review and preserve uncertain copies. A failed operation is never counted as successful. |
| AC-09 | Reverse a move | After a restart, let the user confirm undo of verified moves. Restore only unchanged, identifiable files whose original paths are free. Report occupied, missing or changed paths individually and leave them untouched. |
| AC-10 | Reuse preferences | Relaunch offline and recover saved rules, exclusions, appearance and scheduling preferences. Invalid settings cannot authorize a scan or move. |
| AC-11 | Check later without moving files | Scheduling starts disabled. After opt-in for a specific root, two runs over unchanged inputs produce equivalent findings with independent timestamps. Store reports locally outside the target. Report an unavailable root, prevent overlapping scans and provide a disable action. Never apply a scheduled plan. |
| AC-12 | Try a safe demo | Generate a new synthetic folder outside the project and personal folders. A second demo leaves the first untouched. The same input manifest and settings reproduce the expected preview below. |

### Non-functional requirements

| ID | Quality | Acceptance check |
| --- | --- | --- |
| AC-13 | Integrity and containment | Across normal, canceled and fault-injected runs, find zero overwritten files and zero unaccounted originals. Limit changes to approved source and destination paths, required child folders and local app storage. Reject unsafe operations when containment or identity cannot be verified. |
| AC-14 | Privacy and least privilege | Run the interactive journey offline as a standard Windows user. No elevation, execution of inspected files, outbound transfers of file data, filenames or hashes, or telemetry. Keep reports and history on the machine. |
| AC-15 | Responsiveness and limits | Show progress during large scans and hashing. Bound work and stream large inputs. On cancellation stop accepting new work, report partial results and leave unstarted moves untouched. Disclose any scan limit reached. |
| AC-16 | Accessibility and clarity | Complete selection, preview, confirmation and history review by keyboard in light and dark themes. Show visible focus, text labels for conflicts and distinct empty, canceled and error states. |

## Failure cases and safe outcomes

| Risk | Required response |
| --- | --- |
| Wrong root, traversal, link, junction or reparse point | Reject unsafe roots and destinations. Skip unsafe entries without following them. Recheck the root and destination at execution. Never create a folder during preview. |
| Name collision, including a case variant or a destination created after review | Preserve both original files. Show the conflict and skip the move. Reject Windows reserved names and ambiguous path components. |
| Stale preview, active download or file changing during hashing | Recheck identity and content before acting. Invalidate affected suggestions, exclude unstable duplicate candidates and request a fresh preview. |
| Locked, inaccessible, hidden, system, temporary or excluded file | Skip with a reason. Do not retry with broader privileges. An unreadable root must show an error instead of an empty success. |
| Power loss, disk full, failed history write or cancellation mid-batch | Stop unsafe work. Preserve available copies, distinguish completed and unresolved items and expose recovery on restart. Never guess which copy to discard. |
| Undo after a file was replaced or its original name was reused | Refuse that reversal, explain the conflict and preserve both locations. History cannot guarantee every move is reversible. |

## Reproducible benefit check

This is a **proposed synthetic fixture**, with expected values derived from its manifest. No fixture has been created or timed. Use a fresh temporary root. Each row specifies one file containing only the given ASCII character repeated for the byte count, with no newline. The extensions simulate types. Never open or execute the files as programs.

| Relative path | Character | Bytes | Expected first preview |
| --- | --- | ---: | --- |
| `alpha.pdf` | A | 4 | Conflict with existing case variant |
| `copy.PDF` | A | 4 | Documents |
| `photo.png` | B | 4 | Images |
| `clip.mp4` | C | 8 | Videos |
| `song.mp3` | D | 3 | Audio |
| `bundle.zip` | E | 6 | Archives |
| `setup.exe` | F | 7 | Installers, deselect before applying |
| `notes.txt` | G | 5 | Work by first rule |
| `mystery.zzz` | H | 2 | Other, unsupported for moves |
| `private.txt` | I | 3 | Excluded by name |
| `partial.crdownload` | J | 2 | In progress |
| `Documents/ALPHA.PDF` | K | 1 | Existing destination, preserve |
| `Nested/untouched.txt` | L | 1 | Outside direct scan, preserve |

1. On a case-insensitive Windows fixture, exclude `private.txt`. Place the filename rule `notes*` → `Work` ahead of the extension rule `.txt` → `Text`. Start with a full test inventory of relative paths, byte sizes and hashes, including nested sentinels. The test harness alone may inventory the full fixture.
2. Expect 11 direct files and two directories. Exclude the private and in-progress entries before inventory. The nine inventoried files total 43 bytes. Documents accounts for 13 bytes, Images 4, Videos 8, Audio 3, Archives 6, Installers 7 and Other 2. The unsupported entry counts toward inventory and is skipped for moves.
3. Check for one duplicate pair (`alpha.pdf`, `copy.PDF`) and no match for `photo.png`. Expect seven ready moves, one conflict and three skips across the 11 direct files. Check that preview creates no paths and writes no bytes.
4. Deselect `setup.exe`. Confirm once. Expect six verified moves totaling 30 bytes, five direct files remaining and all 13 files accounted for. Compare each moved file to its own baseline hash. Verify every untouched path and hash, including both sentinels. Restart and undo all six. Compare the original file paths and hashes again, recording any empty folders separately.
5. Compare two fresh identical fixtures. Manually reproduce the same six destination choices on one, allowing multi-select. On the other, count completed moves, confirmations, rule setup and corrections. Count a manual filing action as a move command for one selection to one destination. Report manual move commands minus confirmed FilePilot batches for the same verified outcome. Record folder creation and review effort separately. File count alone cannot establish saved clicks or time.
6. For any timing comparison, use the same machine and settings, start with fresh copies and record OS, app version, trial count and run order. Time manual sorting and the full interactive journey to the same verified end state. Also record scan, hash, preview and apply durations individually. Report raw trials and medians, including failures. No performance or time-saving claim is made here.

## Scope limits and open questions

Recursive scans, multi-root automation, external and network storage, cross-volume moves, content-based classification, near-duplicate detection and additional operating systems are future considerations. Automatic deletion, silent replacement, unattended moves and cloud telemetry are excluded.

| Open decision | Proposed starting point |
| --- | --- |
| Which extensions and filename patterns should be supported initially? | Cover the fixture types and common Windows downloads. Use simple wildcard patterns. Keep unknown files visible as metadata only. |
| What limits keep large folders responsive on the target hardware? | Choose bounded scan and hashing limits in Plan, then measure them on synthetic inputs before setting performance targets. |
| How long should local reports and history be kept? | Separate report retention from recovery records. Protect unresolved operations from expiry. |
| Should undo remove empty folders created by an approved batch? | Leave them in place and report them. Never remove a folder with uncertain ownership or contents. |
