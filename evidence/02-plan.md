# Stage 2 — Plan

**2026-12-20 · Windows · Architecture and safety design**

Define how FilePilot can turn a selected folder into an explainable, user-approved set of same-root moves with durable history and conservative recovery. The starting commit was `6aedf72` ([Understand](01-understand.md)). The user asked to continue after confirming the proposed selector change.

## Session and decisions

- **Model and reasoning.** GPT-6.3 Astra, High, based on the user's confirmation of the recommended Stage 2 settings. The selector was not independently observed. The higher effort suits the interaction of Windows identity checks, stale approvals and recovery across crashes. No further changes were reported during the stage. This confirmation does not establish the Stage 1 settings.
- **Capabilities.** Repository inspection, PowerShell, Git, Markdown editing, official documentation lookup, document validation and diff review.
- **Screenshots.** No selector, prompt or summary screenshot was supplied. The computer-use skill prohibits automating the Codex interface. The exact stage prompt follows below.
- **Commit proposal.** `docs: design desktop architecture and safe file operations`. Record the resulting ID in subsequent evidence or the final summary.
- **Scope.** No application code, native binding, package manifest or test harness was created. The supplied lifecycle guide remains unchanged and untracked.

| Artifact | Decision and alternative |
| --- | --- |
| [Architecture](../docs/02-architecture.md) | Isolate React from file operations in Electron. Compare browser and Tauri trade-offs. Prefer a single-writer JSON Lines journal over SQLite for the initial scope. Use size then SHA-256 for duplicate evidence. |
| [IPC](../docs/ipc-contracts.md) | Use main-owned IDs, strict schemas, scoped jobs and native confirmations. Reject arbitrary paths and renderer-supplied approvals. |
| [File safety](../docs/file-operation-safety.md) | Require tested directory-relative Windows rename with replacement disabled. Reject check-then-rename, copy-and-delete and hard-link workarounds. Preserve uncertain state on restart. |
| [Implementation plan](../docs/implementation-plan.md) | Map the 16 criteria to milestones and tests. Separate starting read-only work from authorizing writes. |
| [Evidence index](README.md), this record and [validation log](logs/02-plan.txt) | Preserve the previous commit reference and distinguish design checks from runtime results. |

## Checks and limitations

| Check | Status | Observed result |
| --- | --- | --- |
| `git status --short --branch`, `git log -3 --oneline` and `Get-Content` | Passed | Exit 0. Read repository rules, Stage 1 requirements, evidence and lifecycle prompt. Only the guide was untracked at start. Sandbox Git reads used a per-command trust exception for this workspace. |
| Reference review | Passed | Checked Electron sender validation, Node rename, copy and sync behavior and Windows naming, handle, ID and rename documentation. Source links are beside the relevant decisions. No platform guarantees were tested. |
| `Get-Command` for local tools | Passed | Found Node and npm. No mmdc, cl.exe or cmake.exe command resolved on PATH. This does not establish compiler installation status. |
| `npm.cmd cache ls mermaid` | Failed | The sandbox denied the first cache lookup. |
| Same cache lookup as project owner | Passed | Exit 0, no matching entries. No dependencies were installed. |
| PowerShell document checks | Passed | Exit 0. All 16 criteria match, 16 IPC names are distinct, 32 local links resolve and the prompt matches. Structural checks passed for both Mermaid diagrams and the Markdown tables. |
| `git diff --check`, explicit `git add`, `git diff --cached --check` and staged review | Passed | Exit 0. Seven documentation and evidence files. Git warned about LF to CRLF conversion in future working copies. |
| Mermaid visual rendering | Not run | No local Mermaid CLI was found. Source structure can be checked independently. |
| Lint, typecheck, runtime tests, packaging and CI | Skipped | Documentation-only stage. No product, native toolchain or workflow was exercised. |
| Windows mutation and recovery gates | Not run | The adapter, crash behavior and portable packaging still require synthetic verification. |

**Stage summary.** Proceed to Build with the isolated shell, capability tests and read-only demo. Then add inventory, rules, preview, journal, checked moves and undo, duplicate reporting and polish. Keep interactive writes disabled until the [safety gates](../docs/implementation-plan.md) pass. Native handle support, journal durability, concurrency with outside writers and packaged binding compatibility remain the largest risks. Scheduling stays deferred to Automate.

## Original stage prompt

```text
Continue FilePilot. Read AGENTS.md, docs/01-understand.md and existing evidence.

Act as a senior desktop software architect. This is the Plan stage. Do not implement application code yet.

Design a Windows-first Electron application with React, TypeScript, Vite, Tailwind CSS, accessible components, Node.js filesystem/crypto APIs, Zod, Vitest and electron-builder.

Define:
1. Main-process, preload and renderer boundaries. Keep filesystem access in the main process. Use context isolation, disabled renderer Node integration, sandboxing where supported, a restrictive content security policy and a small validated IPC API. Do not let renderer input invoke arbitrary file operations.
2. Data models for file inventory, category, rule, duplicate group, plan, move result, history record and settings.
3. File analysis pipeline: select root -> validate root -> scan bounded directory -> classify -> detect duplicates -> generate dry-run plan -> confirm -> apply approved operations -> journal -> eligible undo.
4. Rule evaluation with deterministic precedence, validated relative destination names, exclusions and collision handling. Default to skipping collisions, never overwrite.
5. Safe move and recovery semantics. Compare platform-relevant filesystem primitives and explain their limitations. Require exclusive destination creation, source/destination containment checks, revalidation immediately before writes, and durable intent/result journaling. Handle partial moves, interrupted operations and ambiguous states conservatively; preserve data rather than silently cleaning up. Do not claim race-free or atomic guarantees that the OS APIs cannot provide.
6. Duplicate detection using size groups followed by streaming SHA-256; keep duplicate handling advisory only.
7. Undo semantics: reverse only eligible recorded moves, confirm current file identity/content and original path availability, never overwrite, report conflicts and preserve uncertain files.
8. Local settings and persistence, bounded concurrency, progress, cancellation, error handling and interrupted-session recovery.
9. UI wireframes and user flows: dashboard, scan results, preview, rules, duplicates, history and settings.
10. Test matrix, packaging approach and automation plan. Automation defaults to read-only preview reports; any recurring task requires explicit opt-in and a clear disable action.

Explicitly address Windows case-insensitive paths, reserved names, path traversal, symlinks/junctions/reparse points, permission denied, file locks, large files, in-progress downloads, disk-full errors, stale plans, duplicate names and restart recovery.

Prefer a small, nonrecursive MVP using local same-root folders. If a safe operation cannot be supported on a filesystem, reject it and document the limitation.

Create:
- docs/02-architecture.md (include Mermaid diagrams)
- docs/implementation-plan.md (small milestones and acceptance criteria)
- docs/ipc-contracts.md
- docs/file-operation-safety.md
- evidence/02-plan.md

Explain important alternatives and trade-offs, including Electron versus browser or Tauri, JSON journal versus SQLite, and hash-based versus name-based duplicate detection.

Finish with architecture, risks, implementation sequence and an explicit go/no-go checklist for the Build stage.
```
