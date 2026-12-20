# Working on FilePilot

FilePilot is a Windows-first, offline Electron organizer for one user-selected local folder. Protect the user's files even when that means refusing a move.

## Work one stage at a time

- Read the requested stage in `FilePilot_Codex_Lifecycle_Prompts.md`, [the requirements](docs/01-understand.md), prior decisions and [the evidence index](evidence/README.md). Inspect Git status and history before editing.
- Follow Understand → Plan → Build → Test → Debug → Review → Deploy → Automate. Complete only the requested stage in this session. **Stop after its evidence, diff review, local commit and summary.** Wait for the next stage request. Understand and Plan are documentation only.
- In Review, present read-only findings and wait for approval before product changes. Obtain explicit approval before publishing, pushing publicly, tagging, uploading release assets, or registering or starting a scheduled task.
- Keep changes focused. Preserve unrelated work. Use UTF-8 Markdown, repository-relative links and stable acceptance IDs. When implementation starts, keep filesystem authority in the Electron main process and separate application logic from presentation. Use the project's locked dependencies and scripts.

## File safety

- Operate with ordinary user privileges. Require explicit selection of a supported local root. Inspect direct regular files only. Refuse volume roots, whole user profiles, system and application data, external drives and network shares. Do not follow links, junctions or reparse points. Skip hidden, system, inaccessible, excluded, temporary and in-progress entries.
- Use only supported file types for content reads and moves. Keep destinations to a validated child folder of the same root. Treat unsafe names, uncertain containment, unsupported filesystems and unverifiable file identity as reasons to stop or skip. Never execute a file being inspected.
- Keep scans, duplicate reports, previews and scheduled runs read-only on the selected folder. Scheduling is off by default. Keep settings, history and reports local and outside the user's target folder. No uploads of names, contents, hashes or telemetry.
- Require a current preview, selection and explicit confirmation for each batch. Revalidate immediately before writing. Never overwrite, auto-delete, silently resolve conflicts or automatically move duplicates. Record intent and outcome durably. Preserve uncertain files on failure or interruption. Undo only verified eligible moves with confirmation and an available original path.
- Use disposable synthetic fixtures in a verified temporary directory outside the repository for development, demonstrations and tests. Never point them at real Downloads or personal files. Restrict fixture cleanup to the exact test-owned directory.

## Checks and evidence

Install the locked dependencies with `npm ci`. On Windows x64, compile the helper with `npm run native`. Use `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`. Use `npm run smoke` for the Electron synthetic fixture journey and `node scripts/probe.mjs` for the native move and undo checks. Record failures, skips and untested platforms. For file operations compare synthetic paths, counts and hashes before and after each action.

Inspect new files, verify relative links and review `git status --short`, `git diff` and `git diff --check`. After staging explicit paths, review `git diff --cached` and `git diff --cached --check`.

Follow [the evidence protocol](evidence/README.md). Record observed results separately from expectations and include the original prompt, actual model and effort if known, decisions, limitations and sanitized artifacts. Never commit credentials, private paths, personal files, raw private logs, application data or generated binaries. Commit only reviewed stage files with a descriptive message. Verify the commit ID and remaining working tree, then stop.
