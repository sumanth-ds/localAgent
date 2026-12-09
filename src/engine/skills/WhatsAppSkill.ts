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
import { Linking } from 'react-native';
import { z } from 'zod';
import { Logger } from '../diagnostics/Logger';

const WhatsAppSkillParamsSchema = z.object({
  contact: z.string().optional(),
  phoneNumber: z.string().optional(),
  message: z.string().optional(),
  requireConfirmation: z.boolean().optional().default(true),
});

export class WhatsAppSkill extends EnhancedBaseSkill<z.infer<typeof WhatsAppSkillParamsSchema>> {
  id = 'whatsapp' as const;
  name = 'WhatsApp Messages';
  description = 'Open WhatsApp with pre-filled messages. Note: Cannot send messages directly or verify delivery.';
  category = 'communication' as const;
  supportedActions = ['open', 'compose', 'call'];
  requiredPermissions = [];
  securityTier = 2 as const;
  schema = WhatsAppSkillParamsSchema;

  private contactEngine = ContactResolutionEngine.getInstance();
  private capabilityRegistry = DeviceCapabilityRegistry.getInstance();

  parseIntent(rawIntent: string): Partial<AgentIntent> | null {
    const lower = rawIntent.toLowerCase();
    
    if (!lower.includes('whatsapp')) {
      return null;
    }
    
    // WhatsApp call
    if (lower.includes('whatsapp call') || lower.includes('call on whatsapp') || /call\s+.+?\s+on\s+whatsapp/i.test(lower)) {
      const contactMatch = lower.match(/(?:whatsapp\s+)?call\s+(.+?)(?:\s+on\s+whatsapp)?$/i);
      if (contactMatch) {
        const contact = contactMatch[1].trim();
        return {
          skill: this.id,
          action: 'call',
          params: { contact },
          confidence: 0.88,
          requiresConfirmation: true,
          entities: { contact },
        };
      }
    }
    
    // WhatsApp message
    const messagePatterns = [
      /^(?:send\s+)?(?:an?\s+)?whatsapp\s+(?:message\s+)?(?:to\s+)?(.+?)(?:\s+(?:saying|that|:)\s+(.+))?$/i,
      /^send\s+(.+?)\s+(?:an?\s+)?whatsapp(?:\s+message)?(?:\s+(?:saying|that|:)\s+(.+))?$/i,
      /^message\s+(.+?)\s+on\s+whatsapp(?:\s+(?:saying|that|:)\s+(.+))?$/i,
    ];
    
    for (const pattern of messagePatterns) {
      const match = rawIntent.match(pattern);
      if (match) {
        const contact = match[1].trim();
        const message = match[2]?.trim() || '';
        
        return {
          skill: this.id,
          action: message ? 'compose' : 'open',
          params: { contact, message },
          confidence: 0.85,
          requiresConfirmation: true,
          entities: { contact, message },
        };
      }
    }
    
    // Simple open
    if (lower.includes('open whatsapp')) {
      return {
        skill: this.id,
        action: 'open',
        params: {},
        confidence: 0.95,
        requiresConfirmation: false,
      };
    }
    
    return null;
  }

  async validate(intent: AgentIntent, _context: ToolContext): Promise<ValidationResult> {
    const capabilityCheck = this.capabilityRegistry.checkCapability('whatsapp_message');
    
    if (!capabilityCheck.supported) {
      return {
        isValid: false,
        error: 'WhatsApp is not available on this device',
        suggestedFix: 'Install WhatsApp or use alternative messaging',
        needsConfirmation: false,
      };
    }
    
    const contact = typeof intent.params.contact === 'string' ? intent.params.contact : undefined;
    const phoneNumber = typeof intent.params.phoneNumber === 'string' ? intent.params.phoneNumber : undefined;
    
    // For 'open' action without contact, no validation needed
    if (intent.action === 'open' && !contact && !phoneNumber) {
      return {
        isValid: true,
        needsConfirmation: false,
      };
    }
    
    // Check for target
    if (!contact && !phoneNumber) {
      return {
        isValid: false,
        missingFields: ['contact or phoneNumber'],
        error: 'No recipient specified',
        suggestedFix: 'Specify who to message on WhatsApp',
        needsConfirmation: false,
      };
    }
    
    if (phoneNumber) {
      const validation = await this.contactEngine.validatePhoneNumber(phoneNumber);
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
        needsConfirmation: true,
        confirmationPrompt: intent.action === 'call'
          ? `Open WhatsApp to call ${validation.formatted || phoneNumber}?`
          : intent.params.message
          ? `Open WhatsApp to message ${validation.formatted || phoneNumber}?`
          : `Open WhatsApp for ${validation.formatted || phoneNumber}?`,
      };
    }
    
    if (contact) {
      const resolution = await this.contactEngine.resolveContact(contact, {
        requireExactMatch: false,
        maxResults: 3,
      });
      
      if (!resolution.success || !resolution.bestMatch) {
        return {
          isValid: true, // Still valid, we'll open WhatsApp with the query
          needsConfirmation: true,
          confirmationPrompt: intent.action === 'call'
            ? `Open WhatsApp to search for "${contact}"?`
            : intent.params.message
            ? `Open WhatsApp to message "${contact}"?`
            : `Open WhatsApp for "${contact}"?`,
        };
      }
      
      return {
        isValid: true,
        needsConfirmation: true,
        confirmationPrompt: intent.action === 'call'
          ? `Open WhatsApp to call ${resolution.bestMatch.name}?`
          : intent.params.message
          ? `Open WhatsApp to message ${resolution.bestMatch.name}?`
          : `Open WhatsApp for ${resolution.bestMatch.name}?`,
      };
    }
    
    return {
      isValid: true,
      needsConfirmation: true,
      confirmationPrompt: 'Open WhatsApp?',
    };
  }

  protected async handleAction(action: string, params: Record<string, unknown>, _context?: ToolContext): Promise<SkillActionResult> {
    let whatsappUrl: string;
    let targetName = '';
    let targetPhone = '';
    
    if (params.contact && !params.phoneNumber) {
      const resolution = await this.contactEngine.resolvePhoneNumber(params.contact as string);
      if (resolution.success && resolution.phoneNumber) {
        targetPhone = resolution.phoneNumber;
        targetName = resolution.contactName || (params.contact as string);
      } else {
        // Use contact name as-is for WhatsApp search
        targetName = params.contact as string;
      }
    } else if (params.phoneNumber) {
      const validation = await this.contactEngine.validatePhoneNumber(params.phoneNumber as string);
      if (validation.isValid) {
        targetPhone = validation.formatted || (params.phoneNumber as string);
        targetName = (params.contact as string) || targetPhone;
      } else {
        targetPhone = params.phoneNumber as string;
        targetName = (params.contact as string) || targetPhone;
      }
    }
    
    // Format phone number for WhatsApp (remove + and non-digits, ensure proper format)
    const formattedPhone = targetPhone 
      ? targetPhone.replace(/[^\d]/g, '')
      : '';
    
    const message = typeof params.message === 'string' ? params.message : '';
    const encodedMessage = message ? encodeURIComponent(message) : '';
    
    // Build WhatsApp URL
    if (action === 'call') {
      whatsappUrl = formattedPhone 
        ? `whatsapp://send?phone=${formattedPhone}&text=${encodedMessage}`
        : 'whatsapp://';
    } else if (params.message && formattedPhone) {
      whatsappUrl = `whatsapp://send?phone=${formattedPhone}&text=${encodedMessage}`;
    } else if (formattedPhone) {
      whatsappUrl = `whatsapp://send?phone=${formattedPhone}`;
    } else if (params.message) {
      whatsappUrl = `whatsapp://send?text=${encodedMessage}`;
    } else {
      whatsappUrl = 'whatsapp://';
    }
    
    try {
      await Linking.openURL(whatsappUrl);
      
      let message: string;
      if (action === 'call') {
        message = targetName
          ? `Opening WhatsApp to call ${targetName}${formattedPhone ? ` (${formattedPhone})` : ''}.`
          : 'Opening WhatsApp.';
      } else if (params.message) {
        message = targetName
          ? `Opening WhatsApp to message ${targetName}${formattedPhone ? ` (${formattedPhone})` : ''} with your message.`
          : `Opening WhatsApp with your message.`;
      } else {
        message = targetName
          ? `Opening WhatsApp for ${targetName}${formattedPhone ? ` (${formattedPhone})` : ''}.`
          : 'Opening WhatsApp.';
      }
      
      return {
        success: true,
        message: message + ' (Note: WhatsApp must confirm the message is sent.)',
        data: {
          appOpened: 'WhatsApp',
          targetName,
          targetPhone: formattedPhone || undefined,
          message: params.message || undefined,
          action,
          fallbackUsed: false,
        },
      };
    } catch (err: unknown) {
      Logger.debug('WhatsAppSkill', 'Native WhatsApp intent failed, falling back to web URL', {
        error: err instanceof Error ? err.message : String(err),
      });
      // Fallback to web WhatsApp
      const webUrl = formattedPhone && params.message
        ? `https://wa.me/${formattedPhone}?text=${encodedMessage}`
        : formattedPhone
        ? `https://wa.me/${formattedPhone}`
        : params.message
        ? `https://api.whatsapp.com/send?text=${encodedMessage}`
        : 'https://web.whatsapp.com';
      
      try {
        await Linking.openURL(webUrl);
        return {
          success: true,
          message: `Opened WhatsApp web for ${targetName || 'messaging'}.`,
          data: {
            appOpened: 'WhatsApp Web',
            targetName,
            targetPhone: formattedPhone || undefined,
            message: (params.message as string) || undefined,
            action,
            fallbackUsed: true,
          },
        };
      } catch (webErr: unknown) {
        Logger.warn('WhatsAppSkill', 'Failed to open WhatsApp web fallback', {
          error: webErr instanceof Error ? webErr.message : String(webErr),
        });
        return {
          success: false,
          message: 'WhatsApp is not installed or could not be opened.',
          error: 'WHATSAPP_UNAVAILABLE',
        };
      }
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
    return {
      executionType: 'app_open',
      actualOutcome: 'prepared',
      fallbackUsed: data?.fallbackUsed === true,
      appOpened: (typeof data?.appOpened === 'string' ? data.appOpened : undefined) || 'WhatsApp',
    };
  }

  async verify(
    _executionResult: ExecutionResult,
    _actionResult: SkillActionResult,
    _context: ToolContext
  ): Promise<VerificationResult> {
    return {
      verified: false,
      verificationType: 'unverifiable',
      message: 'WhatsApp opened. Message delivery cannot be verified by this app.',
    };
  }

  async handleError(
    error: unknown,
    _intent: AgentIntent,
    _context: ToolContext
  ): Promise<SkillActionResult> {
    const errObj = error && typeof error === 'object' ? (error as Record<string, unknown>) : null;
    const errorType = (errObj?.error as string) || (errObj?.code as string) || (error instanceof Error ? error.message : 'UNKNOWN_ERROR');
    
    switch (errorType) {
      case 'WHATSAPP_UNAVAILABLE':
        return {
          success: false,
          message: 'WhatsApp is not installed or could not be opened.',
          error: errorType,
          suggestedFollowUp: 'Would you like me to open the WhatsApp web version?',
        };
        
      default:
        return {
          success: false,
          message: `WhatsApp action failed: ${error instanceof Error ? error.message : String(error || 'Unknown error')}`,
          error: errorType,
        };
    }
  }

  protected getLimitations(): string[] {
    return [
      'Cannot send WhatsApp messages directly - only opens WhatsApp app',
      'Cannot verify message delivery or read status',
      'Requires WhatsApp to be installed for native experience',
      'Contact resolution may not match WhatsApp contacts',
      'Web fallback available but requires manual login',
    ];
  }

  protected supportsDirectExecution(): boolean {
    return false; // WhatsApp doesn't provide APIs for direct sending
  }

  protected requiresAppInstallation(): boolean {
    return true; // Requires WhatsApp installation
  }

  protected supportsVerification(): boolean {
    return false; // Cannot verify WhatsApp actions
  }
}