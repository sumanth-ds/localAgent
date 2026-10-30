import { PhoneSkill } from '../src/engine/skills/PhoneSkill';
import { SMSSkill } from '../src/engine/skills/SMSSkill';
import { WhatsAppSkill } from '../src/engine/skills/WhatsAppSkill';
import { DeviceCommandsSkill } from '../src/engine/skills/DeviceCommandsSkill';

describe('Skill Contract Implementation', () => {
  describe('PhoneSkill', () => {
    const skill = new PhoneSkill();

    test('should parse call intent correctly', () => {
      const intent = skill.parseIntent('Call Rahul');
      expect(intent).not.toBeNull();
      expect(intent?.skill).toBe('phone');
      expect(intent?.action).toBe('call_with_speaker');
      expect(intent?.params.contact).toBe('Rahul');
      expect(intent?.confidence).toBeGreaterThan(0.8);
      expect(intent?.requiresConfirmation).toBe(true);
    });

    test('should parse dial intent correctly', () => {
      const intent = skill.parseIntent('Dial +1234567890');
      expect(intent).not.toBeNull();
      expect(intent?.skill).toBe('phone');
      expect(intent?.action).toBe('dial');
      expect(intent?.params.phoneNumber).toBe('+1234567890');
    });

    test('should validate with missing contact', async () => {
      const validation = await skill.validate({
        skill: 'phone',
        action: 'call',
        params: {},
        confidence: 0.9,
        requiresConfirmation: true,
      }, {});
      
      expect(validation.isValid).toBe(false);
      expect(validation.missingFields).toContain('contact or phoneNumber');
    });

    test('should get limitations', () => {
      const limitations = skill.getLimitations();
      expect(limitations).toBeInstanceOf(Array);
      expect(limitations.length).toBeGreaterThan(0);
    });
  });

  describe('SMSSkill', () => {
    const skill = new SMSSkill();

    test('should parse SMS intent with message', () => {
      const intent = skill.parseIntent('Send Rahul an SMS saying I will be late');
      expect(intent).not.toBeNull();
      expect(intent?.skill).toBe('sms');
      expect(intent?.action).toBe('send');
      expect(intent?.params.contact).toBe('Rahul');
      expect(intent?.params.message).toBe('I will be late');
    });

    test('should parse SMS intent without message', () => {
      const intent = skill.parseIntent('Text Rahul');
      expect(intent).not.toBeNull();
      expect(intent?.skill).toBe('sms');
      expect(intent?.action).toBe('compose');
      expect(intent?.params.contact).toBe('Rahul');
    });

    test('should validate with missing message for send action', async () => {
      const validation = await skill.validate({
        skill: 'sms',
        action: 'send',
        params: { contact: 'Rahul' },
        confidence: 0.9,
        requiresConfirmation: true,
      }, {});
      
      expect(validation.isValid).toBe(false);
      expect(validation.missingFields).toContain('message');
    });
  });

  describe('WhatsAppSkill', () => {
    const skill = new WhatsAppSkill();

    test('should parse WhatsApp message intent', () => {
      const intent = skill.parseIntent('Send Rahul a WhatsApp message saying hello');
      expect(intent).not.toBeNull();
      expect(intent?.skill).toBe('whatsapp');
      expect(intent?.action).toBe('compose');
      expect(intent?.params.contact).toBe('Rahul');
      expect(intent?.params.message).toBe('hello');
    });

    test('should parse WhatsApp call intent', () => {
      const intent = skill.parseIntent('Call Rahul on WhatsApp');
      expect(intent).not.toBeNull();
      expect(intent?.skill).toBe('whatsapp');
      expect(intent?.action).toBe('call');
      expect(intent?.params.contact).toBe('Rahul');
    });

    test('should return limitations', () => {
      const limitations = skill.getLimitations();
      expect(limitations).toContain('Cannot send WhatsApp messages directly');
      expect(limitations).toContain('Cannot verify message delivery');
    });

    test('should not support direct execution', () => {
      expect(skill.supportsDirectExecution()).toBe(false);
    });

    test('should require app installation', () => {
      expect(skill.requiresAppInstallation()).toBe(true);
    });
  });

  describe('DeviceCommandsSkill', () => {
    const skill = new DeviceCommandsSkill();

    test('should parse flashlight intent', () => {
      const intent = skill.parseIntent('Turn on flashlight');
      expect(intent).not.toBeNull();
      expect(intent?.skill).toBe('device_commands');
      expect(intent?.action).toBe('torch');
      expect(intent?.params.enabled).toBe(true);
    });

    test('should parse Wi-Fi intent', () => {
      const intent = skill.parseIntent('Turn off Wi-Fi');
      expect(intent).not.toBeNull();
      expect(intent?.skill).toBe('device_commands');
      expect(intent?.action).toBe('wifi');
      expect(intent?.params.enabled).toBe(false);
    });

    test('should parse battery intent', () => {
      const intent = skill.parseIntent('What is my battery level');
      expect(intent).not.toBeNull();
      expect(intent?.skill).toBe('device_commands');
      expect(intent?.action).toBe('battery');
    });

    test('should get limitations', () => {
      const limitations = skill.getLimitations();
      expect(limitations).toContain('Wi-Fi, Bluetooth, Mobile Data, and Hotspot cannot be toggled directly');
    });
  });

  describe('Skill Health Reporting', () => {
    test('all skills should report health', () => {
      const skills = [
        new PhoneSkill(),
        new SMSSkill(),
        new WhatsAppSkill(),
        new DeviceCommandsSkill(),
      ];

      for (const skill of skills) {
        const health = skill.getHealth();
        expect(health).toHaveProperty('id');
        expect(health).toHaveProperty('name');
        expect(health).toHaveProperty('status');
        expect(health).toHaveProperty('isAvailable');
        expect(health).toHaveProperty('requiredPermissions');
        
        // Enhanced health check
        if (typeof (skill as any).getHealth === 'function') {
          const enhancedHealth = (skill as any).getHealth();
          expect(enhancedHealth).toHaveProperty('capabilities');
          expect(enhancedHealth).toHaveProperty('limitations');
          expect(enhancedHealth).toHaveProperty('supportsDirectExecution');
        }
      }
    });
  });
});