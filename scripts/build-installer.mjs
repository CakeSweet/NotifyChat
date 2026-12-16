#!/usr/bin/env node
import { execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const tauriDir = path.join(rootDir, 'src-tauri');
const bundleDir = path.join(tauriDir, 'target', 'release', 'bundle');
const extraArgs = process.argv.slice(2);

function hasCommand(cmd) {
  try {
    execSync(`${cmd} --version`, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

console.log('=== NotifyChat Desktop Installer Compiler ===');

if (!hasCommand('rustc') || !hasCommand('cargo')) {
  console.error('\nError: Rust toolchain (rustc & cargo) is required to compile native Tauri installers.');
  console.error('Install Rust locally from https://rustup.rs/ and re-run:');
  console.error('  npm run build:installer\n');
  console.error('Or push this repository to GitHub to compile Windows (.exe/.msi), macOS (.dmg), and Linux (.AppImage/.deb) installers automatically via GitHub Actions.');
  process.exit(1);
}

console.log('1/3 Type-checking frontend...');
const lintRes = spawnSync('npm', ['run', 'lint'], { stdio: 'inherit', shell: true });
if (lintRes.status !== 0) process.exit(lintRes.status ?? 1);

console.log('\n2/3 Building production web bundle...');
const buildRes = spawnSync('npm', ['run', 'build'], { stdio: 'inherit', shell: true });
if (buildRes.status !== 0) process.exit(buildRes.status ?? 1);

console.log('\n3/3 Compiling native Tauri desktop installer(s)...');
const tauriRes = spawnSync('npx', ['tauri', 'build', ...extraArgs], {
  stdio: 'inherit',
  shell: true,
});
if (tauriRes.status !== 0) process.exit(tauriRes.status ?? 1);

console.log('\nInstaller build complete!');
if (fs.existsSync(bundleDir)) {
  console.log(`Output directory: ${bundleDir}`);
  for (const entry of fs.readdirSync(bundleDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const sub = path.join(bundleDir, entry.name);
    for (const file of fs.readdirSync(sub)) {
      console.log(`  - ${path.join('src-tauri', 'target', 'release', 'bundle', entry.name, file)}`);
    }
  }
}
