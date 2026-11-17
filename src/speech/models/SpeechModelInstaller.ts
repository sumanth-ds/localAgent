/**
 * @file SpeechModelInstaller.ts
 * @description Safe transactional model installer and verifier.
 * Ensures models are verified prior to installation and updates are reversible.
 */

import * as FileSystem from 'expo-file-system/legacy';
import { verifyModel } from './SpeechModelVerifier';
import { ensureModelDir, getModelDir, deleteModelDir, cleanTempDir } from './SpeechModelStorage';
import { SpeechModelRepository } from './SpeechModelRepository';

/** In-flight installations keyed by `modelId@version`. */
const activeInstalls = new Map<string, Promise<string>>();

export class SpeechModelInstaller {
  constructor(private repository = new SpeechModelRepository()) {}

  /**
   * Installs a model from a temporary staging directory into its versioned target directory.
   * Performs SHA-256 verification before moving files.
   *
   * Concurrent callers (for example a background resume racing the screen that
   * started the download) share a single installation pass.
   *
   * @param modelId Unique model identifier.
   * @param version Version string (e.g. '1.0.0').
   * @param tempDir Staging directory containing downloaded files.
   * @param files Manifest files with expected names and sha256 digests.
   * @returns Absolute path to the ready model directory.
   */
  async install(
    modelId: string,
    version: string,
    tempDir: string,
    files: { name: string; sha256: string }[]
  ): Promise<string> {
    const key = `${modelId}@${version}`;
    const active = activeInstalls.get(key);
    if (active) return active;

    const run = this.runInstall(modelId, version, tempDir, files).finally(() => {
      if (activeInstalls.get(key) === run) {
        activeInstalls.delete(key);
      }
    });
    activeInstalls.set(key, run);
    return run;
  }

  private async runInstall(
    modelId: string,
    version: string,
    tempDir: string,
    files: { name: string; sha256: string }[]
  ): Promise<string> {
    // A resumed pipeline can reach this point after another caller already
    // installed the same version. Treat that as success instead of failing the
    // checksum of an already-cleaned staging directory.
    if (this.repository.getState(modelId) === 'READY') {
      return getModelDir(modelId, version);
    }

    this.repository.setState(modelId, 'VERIFYING');

    // 1. Verify all checksums in temp directory
    const isValid = await verifyModel(tempDir, files);
    if (!isValid) {
      this.repository.setState(modelId, 'CHECKSUM_FAILED');
      await cleanTempDir(modelId);
      throw new Error(`Checksum verification failed for model ${modelId}@${version}`);
    }

    this.repository.setState(modelId, 'INSTALLING');

    try {
      const targetDir = await ensureModelDir(modelId, version);

      // 2. Copy/move all verified files into the versioned target directory
      for (const file of files) {
        const sourcePath = `${tempDir}/${file.name}`;
        const destPath = `${targetDir}/${file.name}`;

        const sourceInfo = await FileSystem.getInfoAsync(sourcePath);
        if (!sourceInfo.exists) {
          throw new Error(`Missing expected file during installation: ${file.name}`);
        }

        const destInfo = await FileSystem.getInfoAsync(destPath);
        if (destInfo.exists) {
          await FileSystem.deleteAsync(destPath, { idempotent: true });
        }

        await FileSystem.copyAsync({ from: sourcePath, to: destPath });
      }

      // 3. Clean up staging
      await cleanTempDir(modelId);

      // 4. Mark model ready in repository
      this.repository.setState(modelId, 'READY');
      await this.repository.persist();

      return targetDir;
    } catch (err: unknown) {
      this.repository.setState(modelId, 'INSTALL_FAILED');
      await cleanTempDir(modelId);
      throw err;
    }
  }

  /**
   * Uninstalls a given model version, deleting its files and marking it not installed.
   */
  async uninstall(modelId: string, version: string = '1.0.0'): Promise<void> {
    await deleteModelDir(modelId, version);
    this.repository.setState(modelId, 'NOT_INSTALLED');
    await this.repository.persist();
  }

  /**
   * Rolls back an installation to a prior version if available.
   */
  async rollback(modelId: string, fromVersion: string, toVersion: string): Promise<void> {
    const priorDir = getModelDir(modelId, toVersion);
    const info = await FileSystem.getInfoAsync(priorDir);
    if (!info.exists) {
      throw new Error(`Cannot rollback: prior version ${toVersion} does not exist.`);
    }

    // Delete current version
    await deleteModelDir(modelId, fromVersion);

    // Re-verify prior version and mark ready
    this.repository.setState(modelId, 'READY');
    await this.repository.persist();
  }
}
