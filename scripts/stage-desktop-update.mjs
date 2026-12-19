import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const releaseDir = process.env.RELEASE_DIR
  ? path.resolve(process.env.RELEASE_DIR)
  : path.join(rootDir, 'release');
const distDir = process.env.DIST_DIR
  ? path.resolve(process.env.DIST_DIR)
  : path.join(rootDir, 'dist');
const targetDir = path.join(distDir, 'desktop-updates');

function stripQuotes(value) {
  return value.trim().replace(/^['"]|['"]$/g, '');
}

function normalizeVersion(value) {
  return stripQuotes(value || '').replace(/^v/i, '');
}

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(distDir) || !fs.existsSync(path.join(distDir, 'index.html'))) {
  fail('dist/index.html not found. Run "npm run build" or "npm run electron:build" first.');
}

if (!fs.existsSync(releaseDir)) {
  fail('release/ directory not found. Run "npm run electron:build" on Windows first.');
}

const entries = fs.readdirSync(releaseDir);
const latestYmlName = entries.find((f) => f === 'latest.yml');
const installers = entries.filter((f) => f.toLowerCase().endsWith('.exe'));
const blockmaps = entries.filter((f) => f.toLowerCase().endsWith('.exe.blockmap'));

if (!latestYmlName) {
  fail('release/latest.yml not found. Run "npm run electron:build" on Windows first.');
}

if (installers.length === 0) {
  fail('No Windows .exe installer found in release/. Run "npm run electron:build" on Windows first.');
}

const ymlText = fs.readFileSync(path.join(releaseDir, latestYmlName), 'utf-8');

// Validate latest.yml version matches package.json version (when package.json is present)
const pkgPath = path.join(rootDir, 'package.json');
if (fs.existsSync(pkgPath) && process.env.SKIP_VERSION_CHECK !== 'true') {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
  const ymlVersionMatch = ymlText.match(/^version:\s*(.+)$/m);
  const ymlVersion = ymlVersionMatch ? normalizeVersion(ymlVersionMatch[1]) : '';
  const pkgVersion = normalizeVersion(pkg.version || '');

  if (!ymlVersion) {
    fail('release/latest.yml is missing a valid "version:" field.');
  }
  if (pkgVersion && ymlVersion !== pkgVersion) {
    fail(
      `Version mismatch: release/latest.yml is v${ymlVersion} but package.json is v${pkgVersion}. Rebuild with "npm run electron:build" first.`
    );
  }
}

// Collect installer and blockmap files referenced by latest.yml (supports CRLF and quoted values)
const filesToCopy = new Set([latestYmlName]);
const referencedNames = new Set();

const pathMatch = ymlText.match(/^path:\s*(.+)$/m);
if (pathMatch) {
  referencedNames.add(stripQuotes(pathMatch[1]));
}

for (const match of ymlText.matchAll(/^\s*-\s*url:\s*(.+)$/gm)) {
  referencedNames.add(stripQuotes(match[1]));
}

for (const refName of referencedNames) {
  if (!entries.includes(refName)) {
    fail(`release/latest.yml references "${refName}", but that file was not found in release/.`);
  }
  filesToCopy.add(refName);
  const blockmapName = `${refName}.blockmap`;
  if (entries.includes(blockmapName)) {
    filesToCopy.add(blockmapName);
  }
}

// Fallback only if latest.yml had no explicit path/url entries
if (referencedNames.size === 0) {
  for (const exe of installers) filesToCopy.add(exe);
  for (const bm of blockmaps) filesToCopy.add(bm);
}

fs.mkdirSync(targetDir, { recursive: true });

// Remove stale files from dist/desktop-updates before staging the current release
for (const existing of fs.readdirSync(targetDir)) {
  fs.rmSync(path.join(targetDir, existing), { recursive: true, force: true });
}

for (const fileName of filesToCopy) {
  const src = path.join(releaseDir, fileName);
  const dest = path.join(targetDir, fileName);
  fs.copyFileSync(src, dest);
  const sizeMB = (fs.statSync(dest).size / (1024 * 1024)).toFixed(2);
  console.log(`Staged desktop update file: dist/desktop-updates/${fileName} (${sizeMB} MB)`);
}

console.log('Desktop update files staged and ready for Firebase Hosting deploy to su-i-maizare-3fc63.');
