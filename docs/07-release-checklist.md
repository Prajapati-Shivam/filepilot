# FilePilot v0.1.0 release checklist

- [x] Set product name, application identity, version, icon and Windows x64 portable target.
- [x] Build from the committed source with the npm lockfile and verify which files are packaged.
- [x] Record the checksums, file sizes and Authenticode status.
- [ ] Resolve the standalone wrapper launch failure before distributing that executable. The ZIP contains the tested app.
- [ ] Get the owner's decision on the proposed MIT license and copyright attribution before adding it. Keep third-party notices with the release.
- [x] The owner created the [public GitHub repository](https://github.com/Prajapati-Shivam/filepilot) and pushed the `v0.1.0` tag.
- [x] The owner published the verified ZIP and checksum file on the [v0.1.0 release](https://github.com/Prajapati-Shivam/filepilot/releases/tag/v0.1.0).
- [x] Record the public links and compare GitHub's asset digest and the downloaded checksum file with the verified local ZIP.
- [ ] Independently hash a fresh download of the full ZIP. The verification session could retrieve the checksum file, while the full transfer stalled and the ranged retry received HTTP 429.

See the [release report](07-release.md) for the launch results and open checks.
