# FilePilot

FilePilot helps sort a local Windows Downloads folder while keeping each move under your control. Scan one folder, review a plan and explicitly confirm the files you want to move. Duplicate groups are advisory.

## Windows portable release candidate

The v0.1.0 candidate was tested on Windows 11 x64 build 22631 with local NTFS. Verify the ZIP's SHA-256 against the release report, extract it to a local folder and open `FilePilot.exe` inside. Keep the extracted files together. Windows may display a reputation prompt for this unsigned build. Use a trusted source and follow your organization's app policy. See the [release report](docs/07-release.md).

**Try the demo.** Create a synthetic folder, scan it and look for one four-byte duplicate pair. Build a preview, leave the case-variant collision untouched and deselect the synthetic installer. Confirm six moves, then open History and preview and confirm undo. See the [packaged preview](evidence/screenshots/07-packaged-preview.png).

React renders the interface. The isolated preload exposes a small IPC API, and Electron's main process owns confirmation, local settings and the journal. A Windows helper validates filesystem handles and performs exclusive moves and undo. See the [architecture](docs/02-architecture.md).

## Run from source

Use Windows x64 with Node.js 24 and the Windows .NET Framework 4.x compiler. In PowerShell:

```powershell
npm.cmd ci
npm.cmd run native
npm.cmd run dev
```

The first command installs locked dependencies. The second builds the Windows filesystem helper locally. The third builds and opens the Electron app. Electron 45 can download its pinned binary on first use. To prepare an offline checkout, run `node node_modules/electron/install.js` while connected after installing dependencies.

1. Select **Try demo** to create a disposable synthetic folder, or choose a supported local folder.
2. Select **Scan folder**. Review categories, skipped entries and exact duplicates.
3. Build a preview, check the destinations and deselect any files you want to leave in place.
4. Select **Review moves**. The native confirmation lists the files to move. A collision keeps both files in place.
5. Open **History** and select **Preview undo** for an eligible batch. After restarting, reselect the original folder first. Undo checks identity, content and name availability again.
6. Use **Settings** to configure ordered extension, wildcard, minimum-size and minimum-age rules and filename exclusions.

[Stage 3 preview](evidence/screenshots/03-build-preview.png)

## Safety boundaries

FilePilot targets direct files on verified case-insensitive, internally attached NTFS storage. It refuses unsafe roots and skips hidden, system, reparse, temporary, unsupported or inaccessible entries as applicable. Destination creation and exclusive rename occur only after confirmation. Scans and previews read the target. The app never overwrites or automatically deletes user files. It writes history and settings to its local application data directory.

A rename and its history event are separate operations. Interrupted work is shown for inspection and may block further writes. Recovery preserves ambiguous files, and undo leaves empty folders in place. Duplicate matching covers the primary byte stream. External devices, network shares, recursive sorting and unverified filesystems are outside the supported scope. A plan covers at most 100 approved rows per batch. The app stops after inspecting 10,000 direct entries and disables planning for partial scans.

The demo requires the user's local Windows Temp directory or a verified child of it. FilePilot refuses redirected temporary storage outside that tree and reparse points. A reopened demo keeps its example rules and Demo label.

If saved settings are invalid or unreadable, personal folders stay paused until valid preferences are restored and FilePilot restarts. Keep the original settings for recovery. If history is incomplete, preserve `history.jsonl` and `history.jsonl.checkpoint` together. FilePilot pauses moves and undo when it cannot verify the journal. Manually replacing just one file can break continuity. Avoid opening updated history in older versions.

The [Stage 6 review](docs/06-code-review.md) records the remaining limits. Scheduled reports remain outside this release. The [release checklist](docs/07-release-checklist.md) records publication and licensing decisions.

## Checks

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
node scripts/probe.mjs
npm.cmd run smoke
```

The probe and Electron smoke test use disposable synthetic data. The smoke driver replaces native dialog responses with predetermined fixture choices and exercises the real preload, main process, journal and Windows helper. See the [Stage 3 evidence](evidence/03-build.md) and [file safety design](docs/file-operation-safety.md).
