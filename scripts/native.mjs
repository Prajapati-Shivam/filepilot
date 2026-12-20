import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
mkdirSync('build-native', { recursive: true });
const compiler = join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
const result = spawnSync(compiler, ['/nologo', '/codepage:65001', '/platform:x64', '/target:exe', '/r:System.Web.Extensions.dll', '/out:' + resolve('build-native/FilePilot.Windows.exe'), resolve('native/Windows.cs')], { stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
