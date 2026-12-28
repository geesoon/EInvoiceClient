import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
const root = new URL('..', import.meta.url).pathname;
const counts = new Map();
const undeclared = [];
const multiLicense = [];
let packageEntries = 0;

for (const [relativePath, lockedPackage] of Object.entries(lock.packages)) {
  if (!relativePath || lockedPackage.link || !lockedPackage.version) continue;
  packageEntries += 1;

  let manifestLicense;
  try {
    const manifestPath = join(root, relativePath, 'package.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    manifestLicense = manifest.license
      ?? manifest.licenses?.map(({ type }) => type).filter(Boolean).join(' OR ');
  } catch {
    // A missing installed manifest falls back to the lockfile metadata below.
  }

  const license = manifestLicense ?? lockedPackage.license ?? 'UNDECLARED';
  counts.set(license, (counts.get(license) ?? 0) + 1);
  if (license === 'UNDECLARED') undeclared.push(`${relativePath}@${lockedPackage.version}`);
  if (/[()]|\sOR\s|\sAND\s/.test(license)) {
    multiLicense.push(`${relativePath}@${lockedPackage.version}: ${license}`);
  }
}

console.log(`Versioned package entries: ${packageEntries}`);
console.log('License counts:');
for (const [license, count] of [...counts].sort(([a], [b]) => a.localeCompare(b))) {
  console.log(`  ${license}: ${count}`);
}
console.log(`Undeclared license entries: ${undeclared.length}`);
for (const entry of undeclared) console.log(`  ${entry}`);
console.log(`Multi-license entries: ${multiLicense.length}`);
for (const entry of multiLicense) console.log(`  ${entry}`);
