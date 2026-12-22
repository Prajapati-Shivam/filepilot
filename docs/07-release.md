# FilePilot v0.1.0 Windows release candidate

| Item | Recorded result |
| --- | --- |
| Source | `c1f78e3`, built from a separate clean checkout |
| Verified package | `FilePilot-0.1.0-win-x64.zip`, containing runnable `FilePilot.exe` |
| Size | 158,819,113 bytes |
| SHA-256 | `0277a83425630afe4f8f954825809d30bc8687ac02e23b278a1861d2a7704fb8` |
| Location | `release/verified/` in the working copy, with the companion `.sha256` file |
| Platform | Windows 11 x64, build 22631, local NTFS. Other configurations remain unverified. |
| Signing | Authenticode reported `NotSigned`. Windows may show reputation prompts. |
| GitHub | [Public repository](https://github.com/Prajapati-Shivam/filepilot) and [v0.1.0 release](https://github.com/Prajapati-Shivam/filepilot/releases/tag/v0.1.0), published 2026-12-22. The remote tag resolves to `5f0aafc`. |

The package uses Electron 45.8.2 and electron-builder 26.18.0. It sets application ID `com.filepilot.desktop` and uses the FilePilot icon. The app archive contains the compiled main process, preload, renderer assets and package manifest. The native helper resides under `resources/native`. The runtime ships with Electron's notices and the build tool's supporting files.

Settings, the operation journal and its checkpoint use `%LOCALAPPDATA%\FilePilot`. The packaged smoke verified the journal and checkpoint in its isolated local app-data location and ran the demo, duplicates, preview, six approved moves, history, canceled undo, and confirmed undo after restart. All 13 original file paths and hashes matched. See the [preview capture](../evidence/screenshots/07-packaged-preview.png).

The standalone NSIS wrapper built successfully but failed to launch here. Playwright timed out and a separate normal launch returned exit code 9 without initializing local app state. Its checksum is recorded in the validation log for diagnosis. The public release contains the tested ZIP and its checksum file. The production dependency audit reported zero vulnerabilities. The full lockfile audit reported five high, five moderate and one low in development and packaging dependencies. Review the build tool advisories before using the pipeline with external inputs.

## Build and verify

From a clean Windows x64 checkout with Node.js 24 and the Windows .NET Framework compiler available:

```powershell
npm.cmd ci
npm.cmd run package:win
node scripts/smoke.mjs release/win-unpacked/FilePilot.exe
Compress-Archive -Path 'release/win-unpacked/*' -DestinationPath 'release/FilePilot-0.1.0-win-x64.zip'
Get-FileHash -Algorithm SHA256 release/FilePilot-0.1.0-win-x64.zip
Get-AuthenticodeSignature release/win-unpacked/FilePilot.exe
```

The packaging script uses electron-builder's Windows portable target and explicitly disables publishing. The checksum above identifies the archived candidate. A new build needs its own checksum. See [electron-builder Windows options](https://www.electron.build/v26/docs/win/).

## Publication decisions

MIT is proposed because it permits reuse and redistribution while retaining the copyright and license notices. The owner must approve adoption and specify the copyright attribution. See the [Open Source Initiative's MIT text](https://opensource.org/license/mit).

See the [release notes](07-release-notes.md), [release checklist](07-release-checklist.md), and [deployment evidence](../evidence/07-deploy.md).
