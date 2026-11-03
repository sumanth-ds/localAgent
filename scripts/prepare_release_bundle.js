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

function run() {
  const rootDir = path.resolve(__dirname, '..');
  const apkReleasePath = path.join(
    rootDir,
    'android',
    'app',
    'build',
    'outputs',
    'apk',
    'release',
    'app-release.apk'
  );

  if (!fs.existsSync(apkReleasePath)) {
    console.error(`[CD] Error: Release APK not found at ${apkReleasePath}`);
    process.exit(1);
  }

  const pkgJsonPath = path.join(rootDir, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
  const version = pkg.version || '1.0.0';

  const stats = fs.statSync(apkReleasePath);
  const fileSizeMb = (stats.size / (1024 * 1024)).toFixed(2);
  const sha256 = computeSha256(apkReleasePath);

  const deliveryDir = path.join(rootDir, 'android', 'app', 'build', 'outputs', 'delivery');
  if (!fs.existsSync(deliveryDir)) {
    fs.mkdirSync(deliveryDir, { recursive: true });
  }

  const deliveryApkName = `KVoice-v${version}.apk`;
  const deliveryApkPath = path.join(deliveryDir, deliveryApkName);
  fs.copyFileSync(apkReleasePath, deliveryApkPath);

  // Checksum file
  const checksumContent = `${sha256}  ${deliveryApkName}\n`;
  const checksumPath = path.join(deliveryDir, 'SHA256SUMS.txt');
  fs.writeFileSync(checksumPath, checksumContent, 'utf8');

  // Metadata JSON
  const metadata = {
    appName: 'K Voice (Local Private AI Voice Agent)',
    packageName: 'com.localagent',
    version,
    fileSizeMb: `${fileSizeMb} MB`,
    sizeBytes: stats.size,
    sha256,
    builtAt: new Date().toISOString(),
    supportedAbis: ['arm64-v8a'],
    minSdk: 24,
    targetSdk: 36,
  };

  const metadataPath = path.join(deliveryDir, 'release-metadata.json');
  fs.writeFileSync(metadataPath, JSON.stringify(metadata, null, 2), 'utf8');

  // Release notes markdown
  const releaseNotes = `## K Voice v${version} Production Release

### Package Artifacts
- **File:** \`${deliveryApkName}\`
- **Size:** ${fileSizeMb} MB (${stats.size.toLocaleString()} bytes)
- **SHA-256:** \`${sha256}\`
- **Architecture:** \`arm64-v8a\` (Offline-first / Qualcomm Snapdragon / MediaTek optimized)

### Verification
\`\`\`bash
# Verify checksum on your host machine
sha256sum -c SHA256SUMS.txt

# Verify cryptographic signature
apksigner verify --verbose ${deliveryApkName}
\`\`\`

### Installation
\`\`\`bash
adb install -r ${deliveryApkName}
\`\`\`
`;

  const notesPath = path.join(deliveryDir, 'RELEASE_NOTES.md');
  fs.writeFileSync(notesPath, releaseNotes, 'utf8');

  console.log(`[CD] Successfully prepared delivery bundle:`);
  console.log(`  - Artifact: ${deliveryApkPath} (${fileSizeMb} MB)`);
  console.log(`  - SHA-256:  ${sha256}`);
  console.log(`  - Checksums: ${checksumPath}`);
  console.log(`  - Notes:     ${notesPath}`);
}

run();
