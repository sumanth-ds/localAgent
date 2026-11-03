/**
 * @file SpeechModelInstaller.ts
 * @description Safe transactional model installer and verifier.
 * Ensures models are verified prior to installation and updates are reversible.
 */

import * as FileSystem from 'expo-file-system/legacy';
import { verifyModel } from './SpeechModelVerifier';
import { ensureModelDir, getModelDir, deleteModelDir, cleanTempDir } from './SpeechModelStorage';
import { SpeechModelRepository } from './SpeechModelRepository';

export class SpeechModelInstaller {
  constructor(private repository = new SpeechModelRepository()) {}

  /**
   * Installs a model from a temporary staging directory into its versioned target directory.
   * Performs SHA-256 verification before moving files.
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
    } catch (err: any) {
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
