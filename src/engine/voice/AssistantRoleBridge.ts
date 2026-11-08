import { NativeModules } from 'react-native';

const AssistantRoleModule = NativeModules?.AssistantRoleModule;

export interface AssistantRoleStatus {
  isAvailable: boolean;
  isHeld: boolean;
}

/**
 * TypeScript Bridge for Android Assistant Role management (Phase 5).
 */
export class AssistantRoleBridge {
  private static instance: AssistantRoleBridge | null = null;

  static getInstance(): AssistantRoleBridge {
    if (!this.instance) {
      this.instance = new AssistantRoleBridge();
    }
    return this.instance;
  }

  async isAssistantRoleAvailable(): Promise<boolean> {
    if (!AssistantRoleModule?.isAssistantRoleAvailable) {
      return true; // Mock / fallback
    }
    try {
      return await AssistantRoleModule.isAssistantRoleAvailable();
    } catch {
      return false;
    }
  }

  async isAssistantRoleHeld(): Promise<boolean> {
    if (!AssistantRoleModule?.isAssistantRoleHeld) {
      return false;
    }
    try {
      return await AssistantRoleModule.isAssistantRoleHeld();
    } catch {
      return false;
    }
  }

  async requestAssistantRole(): Promise<boolean> {
    if (!AssistantRoleModule?.requestAssistantRole) {
      return false;
    }
    try {
      return await AssistantRoleModule.requestAssistantRole();
    } catch {
      return false;
    }
  }

  async openAssistantSettings(): Promise<boolean> {
    if (!AssistantRoleModule?.openAssistantSettings) {
      return false;
    }
    try {
      return await AssistantRoleModule.openAssistantSettings();
    } catch {
      return false;
    }
  }

  async getRoleStatus(): Promise<AssistantRoleStatus> {
    const isAvailable = await this.isAssistantRoleAvailable();
    const isHeld = await this.isAssistantRoleHeld();
    return { isAvailable, isHeld };
  }
}
