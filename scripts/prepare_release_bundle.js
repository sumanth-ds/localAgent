/**
 * Release Metadata & Checksum Generator
 * Used in CD pipeline to compute SHA-256 hashes, verify package metadata,
 * and format release changelog for automated GitHub Release delivery.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function computeSha256(filePath) {
  const fileBuffer = fs.readFileSync(filePath);
  const hashSum = crypto.createHash('sha256');
  hashSum.update(fileBuffer);
  return hashSum.digest('hex');
}

function findReleaseApks(rootDir, version) {
  const apkRoot = path.join(rootDir, 'android', 'app', 'build', 'outputs', 'apk');
  const unflavored = path.join(apkRoot, 'release', 'app-release.apk');
  if (fs.existsSync(unflavored)) {
    return [{ flavor: 'universal', srcPath: unflavored, deliveryName: `KVoice-v${version}.apk` }];
  }

  const found = [];
  if (fs.existsSync(apkRoot)) {
    for (const entry of fs.readdirSync(apkRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === 'release') continue;
      const releaseDir = path.join(apkRoot, entry.name, 'release');
      if (!fs.existsSync(releaseDir)) continue;
      for (const file of fs.readdirSync(releaseDir)) {
        if (file.endsWith('.apk')) {
          found.push({
            flavor: entry.name,
            srcPath: path.join(releaseDir, file),
            deliveryName: `KVoice-v${version}-${entry.name}.apk`,
          });
        }
      }
    }
  }
  return found;
}

function run() {
  const rootDir = path.resolve(__dirname, '..');
  const pkgJsonPath = path.join(rootDir, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
  const version = pkg.version || '1.0.0';

  const apks = findReleaseApks(rootDir, version);
  if (apks.length === 0) {
    console.error(`[CD] Error: No release APK found under android/app/build/outputs/apk`);
    process.exit(1);
  }

  const deliveryDir = path.join(rootDir, 'android', 'app', 'build', 'outputs', 'delivery');
  if (!fs.existsSync(deliveryDir)) {
    fs.mkdirSync(deliveryDir, { recursive: true });
  }

  const artifacts = [];
  const checksumLines = [];

  for (const apk of apks) {
    const stats = fs.statSync(apk.srcPath);
    const fileSizeMb = (stats.size / (1024 * 1024)).toFixed(2);
    const sha256 = computeSha256(apk.srcPath);
    const deliveryApkPath = path.join(deliveryDir, apk.deliveryName);
    fs.copyFileSync(apk.srcPath, deliveryApkPath);

    checksumLines.push(`${sha256}  ${apk.deliveryName}`);
    artifacts.push({
      flavor: apk.flavor,
      fileName: apk.deliveryName,
      fileSizeMb: `${fileSizeMb} MB`,
      sizeBytes: stats.size,
      sha256,
      deliveryPath: deliveryApkPath,
    });
  }

  const checksumPath = path.join(deliveryDir, 'SHA256SUMS.txt');
  fs.writeFileSync(checksumPath, checksumLines.join('\n') + '\n', 'utf8');

  const primary = artifacts[0];
  const metadata = {
    appName: 'K Voice (Local Private AI Voice Agent)',
    packageName: 'com.localagent',
    version,
    fileSizeMb: primary.fileSizeMb,
    sizeBytes: primary.sizeBytes,
    sha256: primary.sha256,
    artifacts,
    builtAt: new Date().toISOString(),
    supportedAbis: ['arm64-v8a'],
    minSdk: 24,
    targetSdk: 36,
  };

  const metadataPath = path.join(deliveryDir, 'release-metadata.json');
  fs.writeFileSync(metadataPath, JSON.stringify(metadata, null, 2), 'utf8');

  const artifactBullets = artifacts
    .map(
      (a) =>
        `- **${a.flavor}:** \`${a.fileName}\` — ${a.fileSizeMb} (${a.sizeBytes.toLocaleString()} bytes) | SHA-256: \`${a.sha256}\``
    )
    .join('\n');

  const releaseNotes = `## K Voice v${version} Production Release

### Package Artifacts
${artifactBullets}
- **Architecture:** \`arm64-v8a\` (Offline-first / Qualcomm Snapdragon / MediaTek optimized)

### Verification
\`\`\`bash
# Verify checksum on your host machine
sha256sum -c SHA256SUMS.txt

# Verify cryptographic signature
apksigner verify --verbose ${primary.fileName}
\`\`\`

### Installation
\`\`\`bash
adb install -r ${primary.fileName}
\`\`\`
`;

  const notesPath = path.join(deliveryDir, 'RELEASE_NOTES.md');
  fs.writeFileSync(notesPath, releaseNotes, 'utf8');

  console.log(`[CD] Successfully prepared delivery bundle (${artifacts.length} APK(s)):`);
  for (const a of artifacts) {
    console.log(`  - Artifact: ${a.deliveryPath} (${a.fileSizeMb})`);
    console.log(`  - SHA-256:  ${a.sha256}`);
  }
  console.log(`  - Checksums: ${checksumPath}`);
  console.log(`  - Notes:     ${notesPath}`);
}

run();
