# FilePilot v0.1.0 release checklist

- [x] Set product name, application identity, version, icon and Windows x64 portable target.
- [x] Build from the committed source with the npm lockfile and verify which files are packaged.
- [x] Record the checksums, file sizes and Authenticode status.
- [ ] Resolve the standalone wrapper launch failure before distributing that executable. The ZIP contains the tested app.
- [ ] Get the owner's decision on the proposed MIT license and copyright attribution before adding it. Keep third-party notices with the release.
- [ ] Confirm the public GitHub repository destination and obtain explicit approval before creating or pushing to it, tagging `v0.1.0` or uploading assets.
- [ ] After approval, upload the verified ZIP and checksum file. Use the [release notes](07-release-notes.md).
- [ ] Download the published asset, verify the checksum against the local evidence and record the actual repository and release links.

See the [release report](07-release.md) for the launch results and open checks.
