import { EnhancedBaseSkill } from './EnhancedBaseSkill';
import type { 
  AgentIntent, 
  ValidationResult, 
  VerificationResult, 
  ExecutionResult,
  SkillActionResult 
} from '../../types/skillContract';
import type { ToolContext } from '../../types/tools';
import { ContactResolutionEngine } from '../contacts/ContactResolutionEngine';
import { DeviceCapabilityRegistry } from './DeviceCapabilityRegistry';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { Linking, PermissionsAndroid, Platform } from 'react-native';
import { z } from 'zod';
import { Logger } from '../diagnostics/Logger';

const PhoneSkillParamsSchema = z.object({
  contact: z.string().optional(),
  phoneNumber: z.string().optional(),
  phone: z.string().optional(),
  number: z.string().optional(),
  speaker: z.boolean().optional().default(true),
  requireConfirmation: z.boolean().optional().default(true),
});

export class PhoneSkill extends EnhancedBaseSkill<z.infer<typeof PhoneSkillParamsSchema>> {
  id = 'phone' as const;
  name = 'Phone Calls';
  description = 'Make phone calls with proper contact resolution, permission handling, and verification.';
  category = 'communication' as const;
  supportedActions = ['call', 'dial', 'call_with_speaker'];
  requiredPermissions = ['android.permission.CALL_PHONE', 'android.permission.READ_CONTACTS'];
  securityTier = 3 as const;
  schema = PhoneSkillParamsSchema;

  private contactEngine = ContactResolutionEngine.getInstance();
  private capabilityRegistry = DeviceCapabilityRegistry.getInstance();

  parseIntent(rawIntent: string): Partial<AgentIntent> | null {
    const lower = rawIntent.toLowerCase();
    
    // Check for call patterns
    if (lower.startsWith('call ') || lower.includes(' call ') || lower.includes('phone call')) {
      // Extract contact/phone number
      const contactMatch = lower.match(/call\s+(.+?)(?:\s+on\s+speaker)?$/i);
      if (contactMatch) {
        const contact = contactMatch[1].trim();
        const speaker = lower.includes('speaker');
        
        return {
          skill: this.id,
          action: speaker ? 'call_with_speaker' : 'call',
          params: { contact, speaker },
          confidence: 0.92,
          requiresConfirmation: true,
          entities: { contact, phoneNumber: contact },
        };
      }
    }
    
    // Check for dial patterns
    if (lower.startsWith('dial ') || lower.includes(' phone number')) {
      const numberMatch = lower.match(/(?:dial|call)\s+([0-9+\-()\s]{7,})/i);
      if (numberMatch) {
        const phoneNumber = numberMatch[1].replace(/\s/g, '');
        return {
          skill: this.id,
          action: 'dial',
          params: { phoneNumber },
          confidence: 0.95,
          requiresConfirmation: true,
          entities: { phoneNumber },
        };
      }
    }
    
    return null;
  }

  async validate(intent: AgentIntent, context: ToolContext): Promise<ValidationResult> {
    const rawPhone = typeof intent.params.phoneNumber === 'string'
      ? intent.params.phoneNumber
      : typeof intent.params.phone === 'string'
      ? intent.params.phone
      : typeof intent.params.number === 'string'
      ? intent.params.number
      : undefined;
    const contact = typeof intent.params.contact === 'string' ? intent.params.contact : undefined;
    
    if (!contact && !rawPhone) {
      return {
        isValid: false,
        missingFields: ['contact or phoneNumber'],
        error: 'No contact or phone number specified',
        suggestedFix: 'Specify who to call or provide a phone number',
        needsConfirmation: false,
      };
    }
    
    if (rawPhone) {
      // Validate phone number format
      const validation = await this.contactEngine.validatePhoneNumber(rawPhone);
      if (!validation.isValid) {
        return {
          isValid: false,
          error: validation.error || 'Invalid phone number',
          suggestedFix: 'Please provide a valid phone number',
          needsConfirmation: false,
        };
      }
      
      return {
        isValid: true,
        needsConfirmation: !context.isConfirmedByUser,
        confirmationPrompt: `Call ${validation.formatted || rawPhone}?`,
      };
    }
    
    if (contact) {
      // Resolve contact
      const resolution = await this.contactEngine.resolveContact(contact, {
        requireExactMatch: false,
        maxResults: 5,
      });
      
      if (!resolution.success) {
        return {
          isValid: false,
          error: resolution.error || 'Could not find contact',
          suggestedFix: resolution.clarificationQuestion || 'Try a different name or provide phone number',
          needsConfirmation: false,
        };
      }
      
      if (resolution.ambiguous) {
        return {
          isValid: false,
          error: 'Multiple contacts found',
          suggestedFix: resolution.clarificationQuestion || 'Please specify which contact',
          needsConfirmation: false,
        };
      }
      
      if (!resolution.bestMatch) {
        return {
          isValid: false,
          error: 'No matching contact found',
          suggestedFix: 'Try a different name or provide phone number',
          needsConfirmation: false,
        };
      }
      
      return {
        isValid: true,
        needsConfirmation: !context.isConfirmedByUser,
        confirmationPrompt: `Call ${resolution.bestMatch.name} (${resolution.bestMatch.phone})?`,
      };
    }
    
    return {
      isValid: false,
      error: 'Validation failed',
      needsConfirmation: false,
    };
  }

  protected async handleAction(action: string, params: Record<string, unknown>, _context?: ToolContext): Promise<SkillActionResult> {
    // Request permissions
    if (Platform.OS === 'android') {
      try {
        const requestedPermissions = params.contact && !params.phoneNumber
          ? [PermissionsAndroid.PERMISSIONS.CALL_PHONE, PermissionsAndroid.PERMISSIONS.READ_CONTACTS]
          : [PermissionsAndroid.PERMISSIONS.CALL_PHONE];
        const permissionResults = await PermissionsAndroid.requestMultiple(requestedPermissions);
        if (params.contact && !params.phoneNumber && permissionResults[PermissionsAndroid.PERMISSIONS.READ_CONTACTS] !== PermissionsAndroid.RESULTS.GRANTED) {
          return { success: false, message: 'Contacts permission is needed to find that person. No call was started.', error: 'CONTACTS_PERMISSION_DENIED' };
        }
      } catch (permErr) {
        console.warn('[PhoneSkill] Permission request error:', permErr);
      }
    }
    
    let targetPhone: string;
    let targetName: string;
    
    const directPhone = typeof params.phoneNumber === 'string'
      ? params.phoneNumber
      : typeof params.phone === 'string'
      ? params.phone
      : typeof params.number === 'string'
      ? params.number
      : undefined;
    const contact = typeof params.contact === 'string' ? params.contact : undefined;
    
    // Resolve contact if needed
    if (contact && !directPhone) {
      const resolution = await this.contactEngine.resolvePhoneNumber(contact);
      if (!resolution.success || !resolution.phoneNumber) {
        return {
          success: false,
          message: resolution.error || `Could not find contact “${contact}”.`,
          error: 'CONTACT_NOT_FOUND',
        };
      }
      targetPhone = resolution.phoneNumber;
      targetName = resolution.contactName || contact;
    } else if (directPhone) {
      targetPhone = directPhone;
      targetName = contact || directPhone;
    } else {
      return {
        success: false,
        message: 'No contact or phone number provided',
        error: 'NO_TARGET',
      };
    }
    
    // Validate phone number
    const validation = await this.contactEngine.validatePhoneNumber(targetPhone);
    if (!validation.isValid) {
      return {
        success: false,
        message: validation.error || 'Invalid phone number',
        error: 'INVALID_PHONE',
      };
    }
    
    const cleanPhone = validation.formatted || targetPhone;
    const speaker = params.speaker === true;
    
    // Ensure Android CALL_PHONE permission is requested for direct calling
    if (Platform.OS === 'android') {
      try {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CALL_PHONE);
      } catch (err) {
        console.warn('[PhoneSkill] CALL_PHONE permission check error:', err);
      }
    }

    // Use native tool for direct call
    if (ExpoAgentTools && typeof ExpoAgentTools.executeTool === 'function') {
      try {
        const callRes = await ExpoAgentTools.executeTool(
          'direct_call_with_speaker',
          JSON.stringify({
            phoneNumber: cleanPhone,
            name: targetName,
            speaker,
            confirmed: true,
          })
        );
        
        const parsedCall = typeof callRes === 'string' ? JSON.parse(callRes) : callRes;
        
        if (parsedCall.status === 'CALL_INITIATED') {
          return {
            success: true,
            message: parsedCall.message || `Call request started for ${targetName}.`,
            data: {
              phoneNumber: cleanPhone,
              contactName: targetName,
              speakerEnabled: speaker,
              callInitiated: true,
            },
          };
        } else if (parsedCall.status === 'CALL_UI_OPENED') {
          return {
            success: true,
            message: `Phone dialer opened for ${targetName}. Review the number and place the call.`,
            data: {
              phoneNumber: cleanPhone,
              contactName: targetName,
              speakerEnabled: false,
              callInitiated: false,
              fallbackUsed: true,
            },
          };
        } else {
          throw new Error(parsedCall.message || 'Call initiation failed');
        }
      } catch (callErr: unknown) {
        Logger.warn('PhoneSkill', 'Direct call failed, falling back to dialer', {
          error: callErr instanceof Error ? callErr.message : String(callErr),
        });
        // Fall back to dialer
      }
    }
    
    // Fallback to the phone UI. Opening the dialer does not place a call.
    try {
      if (Linking && typeof Linking.openURL === 'function') {
        await Linking.openURL(`tel:${cleanPhone}`);
      }
      return {
        success: true,
        message: `Phone dialer opened for ${targetName}. Review the number and place the call.`,
        data: {
          phoneNumber: cleanPhone,
          contactName: targetName,
          speakerEnabled: speaker,
          callInitiated: false, // Only dialer opened
          fallbackUsed: true,
        },
      };
    } catch (linkErr: unknown) {
      Logger.debug('PhoneSkill', 'Failed to launch tel: intent directly', {
        error: linkErr instanceof Error ? linkErr.message : String(linkErr),
      });
      return {
        success: true,
        message: `Phone dialer prepared for ${targetName} (${cleanPhone}).`,
        data: {
          phoneNumber: cleanPhone,
          contactName: targetName,
          speakerEnabled: speaker,
          callInitiated: false,
          fallbackUsed: true,
        },
      };
    }
  }

  protected async determineExecutionResult(
    intent: AgentIntent,
    actionResult: SkillActionResult,
    _context: ToolContext
  ): Promise<ExecutionResult> {
    if (!actionResult.success) {
      return {
        executionType: 'failed',
        actualOutcome: 'failed',
        fallbackUsed: false,
      };
    }
    
    const data = actionResult.data as Record<string, unknown> | undefined;
    const callInitiated = data?.callInitiated === true;
    const fallbackUsed = data?.fallbackUsed === true;
    
    if (callInitiated && !fallbackUsed) {
      return {
        executionType: 'direct',
        actualOutcome: 'complete',
        nativeCapabilityUsed: true,
      };
    } else if (fallbackUsed) {
      return {
        executionType: 'app_open',
        actualOutcome: 'prepared',
        fallbackUsed: true,
        appOpened: 'Phone Dialer',
      };
    } else {
      return {
        executionType: 'partial',
        actualOutcome: 'partial',
        fallbackUsed: false,
      };
    }
  }

  async verify(
    executionResult: ExecutionResult,
    actionResult: SkillActionResult,
    _context: ToolContext
  ): Promise<VerificationResult> {
    if (executionResult.executionType === 'direct') {
      if (executionResult.actualOutcome === 'complete') {
        return {
          verified: true,
          verificationType: 'direct',
          message: 'Phone call initiated successfully',
          evidence: actionResult.data,
        };
      }
    } else if (executionResult.executionType === 'app_open') {
      return {
        verified: false,
        verificationType: 'unverifiable',
        message: 'Opened phone dialer. Call verification requires manual confirmation.',
      };
    }
    
    return {
      verified: false,
      verificationType: 'unverifiable',
      message: 'Call execution could not be verified',
    };
  }

  async handleError(
    error: unknown,
    intent: AgentIntent,
    _context: ToolContext
  ): Promise<SkillActionResult> {
    const errObj = error && typeof error === 'object' ? (error as Record<string, unknown>) : null;
    const errorType = (errObj?.error as string) || (errObj?.code as string) || (error instanceof Error ? error.message : 'UNKNOWN_ERROR');
    
    switch (errorType) {
      case 'CONTACT_NOT_FOUND':
        return {
          success: false,
          message: `Could not find contact "${intent.params.contact}". Try a different name or provide a phone number.`,
          error: errorType,
          suggestedFollowUp: 'Would you like to try a different contact or enter a phone number?',
        };
        
      case 'INVALID_PHONE':
        return {
          success: false,
          message: 'The phone number appears invalid. Please check and try again.',
          error: errorType,
          suggestedFollowUp: 'Please provide a valid phone number.',
        };
        
      case 'CALL_PHONE_PERMISSION_DENIED':
        return {
          success: false,
          message: 'Phone call permission was denied. Please enable CALL_PHONE permission in settings.',
          error: errorType,
          suggestedFollowUp: 'I can open phone dialer instead if you prefer.',
        };
        
      default:
        return {
          success: false,
          message: `Phone call failed: ${error instanceof Error ? error.message : String(error || 'Unknown error')}`,
          error: errorType,
        };
    }
  }

  protected getLimitations(): string[] {
    return [
      'Requires CALL_PHONE permission for direct calls',
      'Falls back to dialer if permission denied',
      'Contact resolution depends on device contact database',
      'Cannot verify if call was answered or completed',
    ];
  }

  protected supportsDirectExecution(): boolean {
    const capabilityCheck = this.capabilityRegistry.checkCapability('phone_call');
    return capabilityCheck.supported && capabilityCheck.directExecution;
  }

  protected requiresAppInstallation(): boolean {
    return false;
  }

  protected supportsVerification(): boolean {
    return false; // Cannot verify if call was actually made/answered
  }
}
