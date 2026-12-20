# FilePilot

FilePilot helps sort a local Windows Downloads folder while keeping each move under your control. Scan one folder, review a plan and explicitly confirm the files you want to move. Duplicate groups are advisory.

## Run from source

Use Windows x64 with Node.js 24 and the Windows .NET Framework 4.x compiler. In PowerShell:

```powershell
npm.cmd ci
npm.cmd run native
npm.cmd run dev
```

The first command installs locked dependencies. The second builds the Windows filesystem helper locally. The third builds and opens the Electron app.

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

This Build-stage version includes source execution and synthetic verification. Windows installer packaging, distributed binaries, systematic platform testing and scheduled reports belong to later stages.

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
