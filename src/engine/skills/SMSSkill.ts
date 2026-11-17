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
import { useSettingsStore } from '../../state/useSettingsStore';
import { Logger } from '../diagnostics/Logger';

const SMSSkillParamsSchema = z.object({
  contact: z.string().optional(),
  phoneNumber: z.string().optional(),
  phone: z.string().optional(),
  recipient: z.string().optional(),
  to: z.string().optional(),
  message: z.string().optional(),
  text: z.string().optional(),
  body: z.string().optional(),
  requireConfirmation: z.boolean().optional().default(true),
});

export class SMSSkill extends EnhancedBaseSkill<z.infer<typeof SMSSkillParamsSchema>> {
  id = 'sms' as const;
  name = 'SMS Messages';
  description = 'Send SMS messages with proper contact resolution, message handling, and delivery verification.';
  category = 'communication' as const;
  supportedActions = ['send', 'compose', 'send_direct'];
  requiredPermissions = ['android.permission.SEND_SMS', 'android.permission.READ_CONTACTS'];
  securityTier = 3 as const;
  schema = SMSSkillParamsSchema;

  private contactEngine = ContactResolutionEngine.getInstance();
  private capabilityRegistry = DeviceCapabilityRegistry.getInstance();

  parseIntent(rawIntent: string): Partial<AgentIntent> | null {
    // Patterns for SMS
    const smsPatterns = [
      /send\s+(?:an?\s+)?sms\s+(?:to\s+)?(.+?)(?:\s+(?:saying|that)\s+(.+)|\s*[:,-]\s*(.+))?$/i,
      /send\s+(.+?)\s+(?:an?\s+)?sms(?:\s+(?:saying|that)\s+(.+)|\s*[:,-]\s*(.+))?$/i,
      /text\s+(.+?)(?:\s+(?:saying|that)\s+(.+)|\s*[:,-]\s*(.+))?$/i,
      /message\s+(.+?)(?:\s+(?:saying|that)\s+(.+)|\s*[:,-]\s*(.+))?$/i,
    ];
    
    for (const pattern of smsPatterns) {
      const match = rawIntent.match(pattern);
      if (match) {
        const contact = match[1].trim();
        const message = (match[2] || match[3] || '').trim();
        
        let needsConfirm = true;
        try {
          needsConfirm = useSettingsStore.getState().appPermissions?.sms !== 'FULL';
        } catch (e) {
          Logger.debug('SMSSkill', 'Could not read settings store for SMS permission, defaulting to confirmation', {
            error: e instanceof Error ? e.message : String(e),
          });
        }

        return {
          skill: this.id,
          action: message ? 'send' : 'compose',
          params: { contact, message },
          confidence: 0.90,
          requiresConfirmation: needsConfirm,
          entities: { contact, message },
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
      : typeof intent.params.recipient === 'string'
      ? intent.params.recipient
      : typeof intent.params.to === 'string'
      ? intent.params.to
      : undefined;
    const contact = typeof intent.params.contact === 'string' ? intent.params.contact : undefined;
    const rawMessage = intent.params.message || intent.params.text || intent.params.body;
    const message = (typeof rawMessage === 'string' ? rawMessage : '').trim();
    
    // Check for target
    if (!contact && !rawPhone) {
      return {
        isValid: false,
        missingFields: ['contact or phoneNumber'],
        error: 'No recipient specified',
        suggestedFix: 'Specify who to message or provide a phone number',
        needsConfirmation: false,
      };
    }
    
    // Check for message if action is 'send'
    if (intent.action === 'send' && !message) {
      return {
        isValid: false,
        missingFields: ['message'],
        error: 'No message content provided',
        suggestedFix: 'Please provide the message text',
        needsConfirmation: false,
      };
    }
    
    if (rawPhone) {
      // Validate phone number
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
        confirmationPrompt: message 
          ? `Send SMS to ${validation.formatted || rawPhone}: "${message}"`
          : `Open SMS composer for ${validation.formatted || rawPhone}?`,
      };
    }
    
    if (contact) {
      // Resolve contact
      const resolution = await this.contactEngine.resolveContact(contact, {
        requireExactMatch: false,
        maxResults: 3,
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
        confirmationPrompt: message
          ? `Send SMS to ${resolution.bestMatch.name} (${resolution.bestMatch.phone}): "${message}"`
          : `Open SMS composer for ${resolution.bestMatch.name}?`,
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
        await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.SEND_SMS,
          PermissionsAndroid.PERMISSIONS.READ_CONTACTS,
        ]);
      } catch (e) {
        console.warn('[SMSSkill] Permission request error:', e);
      }
    }
    
    let targetPhone: string;
    let targetName: string;
    const rawMessage = params.message || params.text || params.body;
    const message = typeof rawMessage === 'string' ? rawMessage : '';
    const directPhone = typeof params.phoneNumber === 'string'
      ? params.phoneNumber
      : typeof params.phone === 'string'
      ? params.phone
      : typeof params.recipient === 'string'
      ? params.recipient
      : typeof params.to === 'string'
      ? params.to
      : undefined;
    const contact = typeof params.contact === 'string' ? params.contact : undefined;
    
    // Resolve contact if needed
    if (contact && !directPhone) {
      const resolution = await this.contactEngine.resolvePhoneNumber(contact);
      if (!resolution.success || !resolution.phoneNumber) {
        return {
          success: false,
          message: `Could not find contact "${contact}"`,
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
        message: 'No recipient specified',
        error: 'NO_RECIPIENT',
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
    
    // For 'compose' action or when no message, open SMS app
    if (action === 'compose' || !message) {
      try {
        const smsUrl = `sms:${cleanPhone}${message ? `?body=${encodeURIComponent(message)}` : ''}`;
        if (Linking && typeof Linking.openURL === 'function') {
          await Linking.openURL(smsUrl);
        }
        return {
          success: true,
          message: `Opened SMS composer for ${targetName} (${cleanPhone}).`,
          data: {
            phoneNumber: cleanPhone,
            contactName: targetName,
            message,
            messageSent: false,
            fallbackUsed: true,
          },
        };
      } catch (linkErr: unknown) {
        const msg = linkErr instanceof Error ? linkErr.message : String(linkErr);
        return {
          success: false,
          message: `Failed to open SMS app: ${msg}`,
          error: 'SMS_APP_FAILED',
        };
      }
    }
    
    // For 'send' action with message, try direct sending
    if (ExpoAgentTools) {
      try {
        const smsRes = await ExpoAgentTools.executeTool(
          'send_sms_direct',
          JSON.stringify({
            phoneNumber: cleanPhone,
            message: message,
            name: targetName,
            confirmed: true,
          })
        );
        
        const parsedSms = typeof smsRes === 'string' ? JSON.parse(smsRes) : smsRes;
        
        if (parsedSms.status === 'success') {
          return {
            success: true,
            message: parsedSms.message || `SMS sent to ${targetName}.`,
            data: {
              phoneNumber: cleanPhone,
              contactName: targetName,
              message,
              messageSent: true,
              fallbackUsed: false,
            },
          };
        }

        if (parsedSms.code === 'APP_LOCKED' || parsedSms.status === 'pending_confirmation') {
          return {
            success: false,
            message: parsedSms.message || 'SMS action requires authorization.',
            error: parsedSms.code || 'AUTHORIZATION_REQUIRED',
          };
        }
      } catch (toolErr: unknown) {
        Logger.warn('SMSSkill', 'Direct SMS failed, falling back to SMS app', {
          error: toolErr instanceof Error ? toolErr.message : String(toolErr),
        });
        // Fall back to SMS app
      }
    }
    
    // Final fallback
    try {
      const smsUrl = `sms:${cleanPhone}?body=${encodeURIComponent(message)}`;
      if (Linking && typeof Linking.openURL === 'function') {
        await Linking.openURL(smsUrl);
      }
      return {
        success: true,
        message: `Opened SMS composer for ${targetName} (${cleanPhone}) with your message.`,
        data: {
          phoneNumber: cleanPhone,
          contactName: targetName,
          message,
          messageSent: false,
          fallbackUsed: true,
        },
      };
    } catch (finalErr: unknown) {
      const msg = finalErr instanceof Error ? finalErr.message : String(finalErr);
      return {
        success: false,
        message: `Failed to send SMS: ${msg}`,
        error: 'SMS_FAILED',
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
    const messageSent = data?.messageSent === true;
    const fallbackUsed = data?.fallbackUsed === true;
    
    if (messageSent && !fallbackUsed) {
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
        appOpened: 'SMS App',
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
          message: 'SMS sent successfully',
          evidence: actionResult.data,
        };
      }
    } else if (executionResult.executionType === 'app_open') {
      return {
        verified: false,
        verificationType: 'unverifiable',
        message: 'Opened SMS app. Delivery verification requires manual confirmation.',
      };
    }
    
    return {
      verified: false,
      verificationType: 'unverifiable',
      message: 'SMS execution could not be verified',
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
          message: `Could not find contact "${intent.params.contact}".`,
          error: errorType,
          suggestedFollowUp: 'Would you like to try a different contact or enter a phone number?',
        };
        
      case 'INVALID_PHONE':
        return {
          success: false,
          message: 'The phone number appears invalid.',
          error: errorType,
          suggestedFollowUp: 'Please provide a valid phone number.',
        };
        
      case 'SEND_SMS_PERMISSION_DENIED':
        return {
          success: false,
          message: 'SMS permission was denied. I can open the SMS app instead.',
          error: errorType,
          suggestedFollowUp: 'Would you like me to open the SMS app?',
        };
        
      case 'NO_RECIPIENT':
        return {
          success: false,
          message: 'No recipient specified for the SMS.',
          error: errorType,
          suggestedFollowUp: 'Who would you like to message?',
        };
        
      default:
        return {
          success: false,
          message: `SMS failed: ${error instanceof Error ? error.message : String(error || 'Unknown error')}`,
          error: errorType,
        };
    }
  }

  protected getLimitations(): string[] {
    return [
      'Requires SEND_SMS permission for direct sending',
      'Falls back to SMS app if permission denied',
      'Cannot verify SMS delivery status',
      'Contact resolution depends on device contact database',
      'Message length limited by carrier restrictions',
    ];
  }

  protected supportsDirectExecution(): boolean {
    const capabilityCheck = this.capabilityRegistry.checkCapability('sms_send');
    return capabilityCheck.supported && capabilityCheck.directExecution;
  }

  protected requiresAppInstallation(): boolean {
    return false;
  }

  protected supportsVerification(): boolean {
    return false; // Cannot verify SMS delivery
  }
}