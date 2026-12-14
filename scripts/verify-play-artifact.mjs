#!/usr/bin/env node
/**
 * Fail-closed verification of Google Play APK / AAB and merged manifest artifacts.
 * Inspects merged manifests (uses-permission, uses-permission-sdk-23, services, providers),
 * every DEX file in generated APKs, and AAB DEX/split APKs via pinned Bundletool when available.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const PINNED_BUNDLETOOL_VERSION = '1.17.2';
const DEFAULT_BUNDLETOOL_JAR = path.join(
  REPO_ROOT,
  'tools',
  'bundletool',
  `bundletool-all-${PINNED_BUNDLETOOL_VERSION}.jar`
);

const PROHIBITED_PERMISSIONS = [
  'android.permission.REQUEST_INSTALL_PACKAGES',
  'android.permission.SEND_SMS',
  'android.permission.QUERY_ALL_PACKAGES',
  'android.permission.BIND_ACCESSIBILITY_SERVICE',
];

const PROHIBITED_DEX_IDENTIFIERS = [
  'AgentAccessibilityService',
  'UIActionExecutor',
  'UIHierarchyInspector',
  'UIVerifier',
  'UIVisionFallback',
  'DirectAccessibilityBridge',
  'DirectCapabilityProvider',
];

const REQUIRED_PLAY_MARKERS = [
  'com.localagent.distribution.PlayCapabilityProvider',
];

const args = new Set(process.argv.slice(2));
const variant = args.has('--debug') ? 'playDebug' : 'playRelease';
const requireBundletool = args.has('--require-bundletool');

function fail(message) {
  console.error(`[verify-play-artifact] FAIL: ${message}`);
  process.exit(1);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function inspectManifestXml(xmlText, sourceLabel) {
  for (const perm of PROHIBITED_PERMISSIONS) {
    const permRegex = new RegExp(
      `<(?:uses-permission|uses-permission-sdk-23)[^>]*android:name=["']${escapeRegExp(perm)}["']`,
      'i'
    );
    if (permRegex.test(xmlText)) {
      fail(`Prohibited permission '${perm}' found in ${sourceLabel}`);
    }
  }

  for (const forbidden of PROHIBITED_DEX_IDENTIFIERS) {
    if (xmlText.includes(forbidden)) {
      fail(`Prohibited component/reference '${forbidden}' found in ${sourceLabel}`);
    }
  }

  for (const required of REQUIRED_PLAY_MARKERS) {
    if (!xmlText.includes(required)) {
      fail(`Required Play marker '${required}' missing in ${sourceLabel}`);
    }
  }
}

function inspectDexBytes(dexBytes, sourceLabel) {
  if (!dexBytes || dexBytes.length < 112) {
    fail(`Unreadable or truncated DEX file: ${sourceLabel}`);
  }
  const magic = Buffer.from(dexBytes.subarray(0, 4)).toString('ascii');
  if (magic !== 'dex\n') {
    fail(`Invalid DEX magic header in ${sourceLabel}: ${magic}`);
  }
  const textView = Buffer.from(dexBytes).toString('latin1');
  for (const id of PROHIBITED_DEX_IDENTIFIERS) {
    if (textView.includes(id)) {
      fail(`Prohibited Direct-only symbol '${id}' found in DEX: ${sourceLabel}`);
    }
  }
}

function inspectApkBuffer(apkBuffer, label) {
  let entries;
  try {
    entries = unzipSync(new Uint8Array(apkBuffer));
  } catch (err) {
    fail(`Failed to unzip APK '${label}': ${err instanceof Error ? err.message : String(err)}`);
  }

  const dexNames = Object.keys(entries).filter((name) => /^classes\d*\.dex$/i.test(name));
  if (dexNames.length === 0) {
    fail(`No DEX files found inside APK '${label}'`);
  }
  for (const dexName of dexNames) {
    inspectDexBytes(entries[dexName], `${label}:${dexName}`);
  }
  console.log(`[verify-play-artifact] Verified ${dexNames.length} DEX file(s) in ${label}`);
}

function main() {
  const mergedManifestCandidates =
    variant === 'playDebug'
      ? [
          path.join(
            REPO_ROOT,
            'android/app/build/intermediates/merged_manifests/playDebug/processPlayDebugManifest/AndroidManifest.xml'
          ),
        ]
      : [
          path.join(
            REPO_ROOT,
            'android/app/build/intermediates/merged_manifests/playRelease/processPlayReleaseManifest/AndroidManifest.xml'
          ),
        ];

  const mergedManifestPath = mergedManifestCandidates.find((p) => fs.existsSync(p));
  if (!mergedManifestPath) {
    fail(`Merged manifest not found for ${variant}. Checked: ${mergedManifestCandidates.join(', ')}`);
  }
  inspectManifestXml(fs.readFileSync(mergedManifestPath, 'utf8'), path.relative(REPO_ROOT, mergedManifestPath));
  console.log(`[verify-play-artifact] Merged manifest clean: ${path.relative(REPO_ROOT, mergedManifestPath)}`);

  const apkPath =
    variant === 'playDebug'
      ? path.join(REPO_ROOT, 'android/app/build/outputs/apk/play/debug/app-play-debug.apk')
      : path.join(REPO_ROOT, 'android/app/build/outputs/apk/play/release/app-play-release.apk');

  if (!fs.existsSync(apkPath)) {
    fail(`Expected Play APK not found at ${path.relative(REPO_ROOT, apkPath)}`);
  }
  inspectApkBuffer(fs.readFileSync(apkPath), path.relative(REPO_ROOT, apkPath));

  if (variant === 'playRelease') {
    const aabPath = path.join(REPO_ROOT, 'android/app/build/outputs/bundle/playRelease/app-play-release.aab');
    if (!fs.existsSync(aabPath)) {
      fail(`Expected Play AAB not found at ${path.relative(REPO_ROOT, aabPath)}`);
    }
    const aabEntries = unzipSync(new Uint8Array(fs.readFileSync(aabPath)));
    const aabDexEntries = Object.keys(aabEntries).filter((name) => /\.dex$/i.test(name));
    if (aabDexEntries.length === 0) {
      fail(`No DEX entries found inside AAB: ${path.relative(REPO_ROOT, aabPath)}`);
    }
    for (const dexName of aabDexEntries) {
      inspectDexBytes(aabEntries[dexName], `${path.relative(REPO_ROOT, aabPath)}:${dexName}`);
    }
    console.log(`[verify-play-artifact] Verified ${aabDexEntries.length} DEX file(s) inside AAB`);

    const bundletoolJar = process.env.BUNDLETOOL_JAR || DEFAULT_BUNDLETOOL_JAR;
    if (fs.existsSync(bundletoolJar)) {
      const outApks = path.join(REPO_ROOT, 'android/app/build/outputs/bundle/playRelease/verified-play.apks');
      if (fs.existsSync(outApks)) fs.unlinkSync(outApks);
      execFileSync(
        'java',
        ['-jar', bundletoolJar, 'build-apks', `--bundle=${aabPath}`, `--output=${outApks}`, '--mode=default'],
        { stdio: 'inherit' }
      );
      const apksArchive = unzipSync(new Uint8Array(fs.readFileSync(outApks)));
      const splitApkNames = Object.keys(apksArchive).filter((name) => name.endsWith('.apk'));
      if (splitApkNames.length === 0) {
        fail('Bundletool produced zero APKs from Play AAB.');
      }
      for (const splitName of splitApkNames) {
        inspectApkBuffer(apksArchive[splitName], `bundletool:${splitName}`);
      }
    } else if (requireBundletool) {
      fail(`Pinned Bundletool JAR missing at ${bundletoolJar} (version ${PINNED_BUNDLETOOL_VERSION})`);
    } else {
      console.warn(
        `[verify-play-artifact] Notice: Bundletool JAR not found at ${bundletoolJar}; AAB DEX inspected directly.`
      );
    }
  }

  console.log(`[verify-play-artifact] PASS: ${variant} artifact is Play-policy compliant.`);
}

main();
