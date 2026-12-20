# Stage 1 — Understand

**2026-12-20 · Windows · Documentation only**

The objective was to define who needs FilePilot, what a safe first release should do and how to verify the benefit without touching personal files.

## Stage summary

The [requirements](../docs/01-understand.md) give a Windows user a way to review a folder, explain the proposed sorting, approve individual moves and inspect or reverse eligible work. They define 12 functional and four non-functional acceptance criteria. The [repository instructions](../AGENTS.md) limit each session to one stage and require synthetic tests and sanitized evidence.

The proposed 13-file example gives later tests a known duplicate pair, a same-size nonmatch, an occupied destination and six selected moves. The arithmetic was checked against the written manifest. No software, time savings or file integrity results are claimed.

## Session record

| Field | Record |
| --- | --- |
| Model | Codex, GPT-6 family. The exact model selector label was requested and remains unverified. |
| Reasoning effort | Requested from the user. The session does not expose the selector value. |
| Rationale | The guide suggests GPT-6.2 Sol with Medium effort for scoping, safety constraints and measurable requirements. That level of work suits a documentation stage. The actual selector choice and its rationale are unconfirmed. |
| Changes | No model or effort change initiated during the stage. |
| Capabilities used | Read the supplied Markdown and repository state, edited text files, ran PowerShell and Git, checked documentation and reviewed changes. |
| Screenshots | Not captured. The computer-use skill prohibits automating the Codex interface. Prompt text is preserved below. No selector or final-output screenshot is available. |
| Log | [Sanitized requirements checks](logs/01-understand.txt) |
| Proposed commit | `docs: define FilePilot problem and safety requirements` |
| Commit reference | Record the verified hash in subsequent evidence or the final summary. |

## Decisions and alternatives

- A local Electron desktop app supports explicit folder access and offline operation. No hosted service, file upload or user account is needed.
- Direct files and same-root child destinations bound the first release. Recursive and multi-drive sorting expand the risk of unintended access.
- Exclusions precede ordered rules and category defaults. The proposal keeps unknown extensions visible as metadata and skips their content and moves.
- Preview and individual approval preserve user control. Name conflicts block a move. Duplicate findings are advisory. Recurring work is limited to opt-in reports.
- A matched manual trial can measure filing commands, review overhead and time. Counting files alone would miss multi-select and setup effort.

## Files and verification

Created [AGENTS.md](../AGENTS.md), [the requirements](../docs/01-understand.md), [the evidence index](README.md), this stage record and [the check log](logs/01-understand.txt). The supplied guide was left unchanged.

| Check or command | Status | Observed result |
| --- | --- | --- |
| Initial `git status --short --branch` and `git log` | Failed | No Git repository existed. The project folder contained the guide alone. |
| `git init` | Passed | Created an empty local repository. |
| First status after initialization | Failed | Git refused mismatched ownership. The sandbox account had created the Git directory. Some subsequent sandbox processes also failed to start. |
| Ownership repair with `Set-Acl` | Failed | Windows denied the change, exit 1. |
| Restore the new Git directory under the project owner and rerun `git status --short --branch` | Passed | Verified the repository was empty, transferred the existing metadata into an owner-created directory and removed the vacated empty directory. Status succeeded, exit 0. No global Git trust change. |
| `Get-Content` and PowerShell checks of criteria and fixture rows | Passed | Exit 0. AC-01 through AC-16 are unique and sequential. The written inventory, selection totals and repeated-byte patterns agree with the expected values. |
| PowerShell comparison of the prompt, links and file hygiene | Passed | Exit 0. The Stage 1 prompt matches the guide after line-ending normalization. All 14 local links resolve within the five files. UTF-8, trailing whitespace and selected private-data pattern checks passed. |
| `git diff` and `git diff --check` before staging | Passed | Exit 0. No tracked changes existed. New files require separate review. |
| `git add` with five explicit paths, `git diff --cached --check` and staged diff review | Passed | Exit 0. Only the four requested documents and sanitized log were staged. Git warned about Windows line-ending conversion. The original guide remains untracked. |
| Lint, typecheck, unit tests, desktop smoke tests and build | Skipped | This stage has no package manifest, application or test harness. |
| File safety, duplicate detection, recovery, scheduling and timed comparison | Not run | These are acceptance targets for later stages. No demo or personal files were scanned. |

**Open questions.** Finalize supported extensions and patterns, choose limits for large folders, decide retention for reports and history, and confirm whether undo leaves empty folders. See the proposed defaults in [the requirements](../docs/01-understand.md).

## Original request

```text
[FilePilot_Codex_Lifecycle_Prompts.md](FilePilot_Codex_Lifecycle_Prompts.md) execute **one lifecycle stage at a time**, capturing evidence and committing changes after each stage.
```

## Stage prompt from the supplied guide

```text
We are building FilePilot, a solo project for a Codex challenge covering eight software development lifecycle stages.

FilePilot solves an annoyance I experience: my Downloads folder gets cluttered with PDFs, screenshots, ZIP archives, installers and other files. Manually sorting them is repetitive, duplicate files waste space, and deleting or moving files carelessly can cause data loss.

Act as a product analyst for the Understand stage. Propose a Windows-first, local-first Electron desktop application with:
- User-selected folder scanning and file inventory
- Automatic extension-based categorization
- Custom organization rules
- Preview of planned moves, skipped files and conflicts
- Explicitly approved organization with no overwrites
- Exact duplicate detection by file size and SHA-256
- Persistent operation history, eligible undo and recovery
- Configurable exclusions
- Scheduled read-only scans and reports
- A synthetic demo folder

Define the problem statement, target users, user journey, pain points, functional requirements, non-functional requirements and measurable acceptance criteria. Define what is MVP and what is future work.
Identify risks such as data loss, name collisions, interrupted operations, locked files, symlinks/junctions, stale previews and unintended filesystem access.
Suggest a way to measure the benefit using a reproducible synthetic folder (manual actions avoided, scan/organization results and actual timings if later measured). Do not invent baseline measurements or user research.

Establish project safety rules:
- Inspect only explicitly selected folders and supported file types.
- Never delete files automatically or overwrite an existing file.
- Preview and ask for approval before applying any moves.
- Use synthetic temporary fixtures for development and testing, not personal files.
- Keep data local. Do not upload file content, filenames, hashes or telemetry.
- Default scheduling is preview/report-only.

Create:
- AGENTS.md
- docs/01-understand.md
- evidence/README.md
- evidence/01-understand.md

AGENTS.md must define repository conventions, safe filesystem boundaries, testing commands once available, evidence requirements, and a rule to stop at the current lifecycle stage.

Do not implement application code. Finish with the requirements summary, open questions and proposed Git commit.
```
