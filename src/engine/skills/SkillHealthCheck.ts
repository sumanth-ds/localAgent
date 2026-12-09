import { SkillRegistry } from './SkillRegistry';
import { DeviceCapabilityRegistry } from './DeviceCapabilityRegistry';
import type { AgentSkill } from '../../types/skills';

interface DiagnosableSkill extends AgentSkill {
  supportsDirectExecution?: () => boolean;
  supportsVerification?: () => boolean;
  getLimitations?: () => string[];
}

export interface SkillDiagnostic {
  skillId: string;
  skillName: string;
  status: 'PASS' | 'PARTIAL' | 'UNSUPPORTED' | 'PERMISSION_REQUIRED' | 'FAILED';
  intentAccuracy: number;
  executionCapability: 'direct' | 'app_open' | 'partial' | 'none';
  verificationCapability: 'full' | 'partial' | 'none';
  limitations: string[];
  recommendedAction?: string;
}

export interface HealthCheckSummary {
  totalSkills: number;
  passingSkills: number;
  partiallyWorking: number;
  unsupported: number;
  failed: number;
  overallStatus: 'HEALTHY' | 'DEGRADED' | 'UNHEALTHY';
  criticalIssues: string[];
  capabilityReport: Array<{
    capability: string;
    status: string;
    message: string;
  }>;
}

export class SkillHealthCheck {
  private skillRegistry = SkillRegistry.getInstance();
  private capabilityRegistry = DeviceCapabilityRegistry.getInstance();

  async runDiagnostics(): Promise<SkillDiagnostic[]> {
    const diagnostics: SkillDiagnostic[] = [];
    const skills = this.skillRegistry.getAllSkills();

    for (const skill of skills) {
      const diagnostic = await this.diagnoseSkill(skill);
      diagnostics.push(diagnostic);
    }

    return diagnostics;
  }

  async getHealthSummary(): Promise<HealthCheckSummary> {
    const diagnostics = await this.runDiagnostics();
    
    const passingSkills = diagnostics.filter(d => d.status === 'PASS').length;
    const partiallyWorking = diagnostics.filter(d => d.status === 'PARTIAL').length;
    const unsupported = diagnostics.filter(d => d.status === 'UNSUPPORTED').length;
    const failed = diagnostics.filter(d => d.status === 'FAILED').length;
    
    let overallStatus: 'HEALTHY' | 'DEGRADED' | 'UNHEALTHY' = 'HEALTHY';
    if (failed > 0 || unsupported > diagnostics.length * 0.3) {
      overallStatus = 'UNHEALTHY';
    } else if (partiallyWorking > 0 || unsupported > 0) {
      overallStatus = 'DEGRADED';
    }
    
    const criticalIssues = diagnostics
      .filter(d => d.status === 'FAILED' || d.status === 'UNSUPPORTED')
      .map(d => `${d.skillName}: ${d.recommendedAction || 'Check configuration'}`);
    
    const capabilityReport = this.capabilityRegistry.getCapabilitySummary().map((item) => ({
      capability: item.displayName,
      status: item.status,
      message: item.message,
    }));

    return {
      totalSkills: diagnostics.length,
      passingSkills,
      partiallyWorking,
      unsupported,
      failed,
      overallStatus,
      criticalIssues,
      capabilityReport,
    };
  }

  private async diagnoseSkill(skill: DiagnosableSkill): Promise<SkillDiagnostic> {
    const health = skill.getHealth();
    
    // Check if skill is available
    if (!health.isAvailable) {
      return {
        skillId: skill.id,
        skillName: skill.name,
        status: 'FAILED',
        intentAccuracy: 0,
        executionCapability: 'none',
        verificationCapability: 'none',
        limitations: [health.lastError || 'Skill not available'],
        recommendedAction: 'Check permissions or skill configuration',
      };
    }
    
    // Check for enhanced skill capabilities
    let executionCapability: 'direct' | 'app_open' | 'partial' | 'none' = 'none';
    let verificationCapability: 'full' | 'partial' | 'none' = 'none';
    let limitations: string[] = [];
    
    if (typeof skill.supportsDirectExecution === 'function') {
      executionCapability = skill.supportsDirectExecution() ? 'direct' : 'app_open';
    }
    
    if (typeof skill.supportsVerification === 'function') {
      verificationCapability = skill.supportsVerification() ? 'full' : 'partial';
    }
    
    if (typeof skill.getLimitations === 'function') {
      limitations = skill.getLimitations();
    }
    
    // Determine status based on capabilities
    let status: 'PASS' | 'PARTIAL' | 'UNSUPPORTED' | 'PERMISSION_REQUIRED' | 'FAILED' = 'PASS';
    
    if (executionCapability === 'none') {
      status = 'UNSUPPORTED';
    } else if (executionCapability === 'app_open') {
      status = 'PARTIAL';
    } else if (skill.requiredPermissions && skill.requiredPermissions.length > 0) {
      // Check if permissions are likely granted (simplified check)
      const hasCriticalPermissions = skill.requiredPermissions.some((p: string) => 
        p.includes('CALL_PHONE') || p.includes('SEND_SMS') || p.includes('CAMERA')
      );
      if (hasCriticalPermissions) {
        status = 'PERMISSION_REQUIRED';
      }
    }
    
    // Estimate intent accuracy based on skill type
    let intentAccuracy = 0.85; // Base accuracy
    if (skill.id === 'phone' || skill.id === 'sms') {
      intentAccuracy = 0.92;
    } else if (skill.id === 'whatsapp') {
      intentAccuracy = 0.88;
    } else if (skill.id === 'device_commands') {
      intentAccuracy = 0.95;
    } else if (skill.id === 'calculator') {
      intentAccuracy = 0.98;
    }
    
    return {
      skillId: skill.id,
      skillName: skill.name,
      status,
      intentAccuracy,
      executionCapability,
      verificationCapability,
      limitations,
      recommendedAction: this.getRecommendedAction(status, executionCapability, limitations),
    };
  }

  private getRecommendedAction(
    status: string,
    executionCapability: string,
    limitations: string[]
  ): string | undefined {
    switch (status) {
      case 'UNSUPPORTED':
        return 'This feature is not supported on this device/OS.';
      case 'PERMISSION_REQUIRED':
        return 'Grant required permissions in device settings.';
      case 'PARTIAL':
        if (executionCapability === 'app_open') {
          return 'Requires manual action in opened app.';
        }
        break;
      case 'FAILED':
        return 'Check skill configuration and dependencies.';
    }
    
    if (limitations.length > 0) {
      return `Limitations: ${limitations.join(', ')}`;
    }
    
    return undefined;
  }

  async generateSkillMatrix(): Promise<Array<{
    skill: string;
    intent: string;
    execution: string;
    verification: string;
    result: string;
  }>> {
    const diagnostics = await this.runDiagnostics();
    
    return diagnostics.map(diagnostic => ({
      skill: diagnostic.skillName,
      intent: diagnostic.intentAccuracy >= 0.9 ? '✓' : diagnostic.intentAccuracy >= 0.7 ? '~' : '✗',
      execution: diagnostic.executionCapability === 'direct' ? '✓' : 
                 diagnostic.executionCapability === 'app_open' ? '~' : '✗',
      verification: diagnostic.verificationCapability === 'full' ? '✓' : 
                    diagnostic.verificationCapability === 'partial' ? '~' : '✗',
      result: diagnostic.status === 'PASS' ? 'PASS' : 
              diagnostic.status === 'PARTIAL' ? 'PARTIAL' : 
              diagnostic.status === 'UNSUPPORTED' ? 'UNSUPPORTED' : 'FAILED',
    }));
  }
}
