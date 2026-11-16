import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { PhoneSkill } from '../src/engine/skills/PhoneSkill';
import { SMSSkill } from '../src/engine/skills/SMSSkill';
import { WhatsAppSkill } from '../src/engine/skills/WhatsAppSkill';
import { DeviceCommandsSkill } from '../src/engine/skills/DeviceCommandsSkill';

describe('Skill Contract Implementation', () => {
  describe('PhoneSkill', () => {
    const skill = new PhoneSkill();

    test('should parse call intent correctly', () => {
      const intent = skill.parseIntent('Call Rahul');
      assert.notEqual(intent, null);
      assert.equal(intent?.skill, 'phone');
      assert.equal(intent?.action, 'call');
      assert.equal(intent?.params.contact?.toLowerCase(), 'rahul');
      assert.ok(intent?.confidence !== undefined && intent.confidence > 0.8);
      assert.equal(intent?.requiresConfirmation, true);
    });

    test('should parse dial intent correctly', () => {
      const intent = skill.parseIntent('Dial +1234567890');
      assert.notEqual(intent, null);
      assert.equal(intent?.skill, 'phone');
      assert.equal(intent?.action, 'dial');
      assert.equal(intent?.params.phoneNumber, '+1234567890');
    });

    test('should validate with missing contact', async () => {
      const validation = await skill.validate({
        skill: 'phone',
        action: 'call',
        params: {},
        confidence: 0.9,
        requiresConfirmation: true,
      }, {});

      assert.equal(validation.isValid, false);
      assert.ok(validation.missingFields?.includes('contact or phoneNumber'));
    });

    test('should get limitations', () => {
      const limitations = skill.getLimitations();
      assert.ok(Array.isArray(limitations));
      assert.ok(limitations.length > 0);
    });
  });

  describe('SMSSkill', () => {
    const skill = new SMSSkill();

    test('should parse SMS intent with message', () => {
      const intent = skill.parseIntent('Send Rahul an SMS saying I will be late');
      assert.notEqual(intent, null);
      assert.equal(intent?.skill, 'sms');
      assert.equal(intent?.action, 'send');
      assert.equal(intent?.params.contact, 'Rahul');
      assert.equal(intent?.params.message, 'I will be late');
    });

    test('should parse SMS intent without message', () => {
      const intent = skill.parseIntent('Text Rahul');
      assert.notEqual(intent, null);
      assert.equal(intent?.skill, 'sms');
      assert.equal(intent?.action, 'compose');
      assert.equal(intent?.params.contact, 'Rahul');
    });

    test('should validate with missing message for send action', async () => {
      const validation = await skill.validate({
        skill: 'sms',
        action: 'send',
        params: { contact: 'Rahul' },
        confidence: 0.9,
        requiresConfirmation: true,
      }, {});

      assert.equal(validation.isValid, false);
      assert.ok(validation.missingFields?.includes('message'));
    });
  });

  describe('WhatsAppSkill', () => {
    const skill = new WhatsAppSkill();

    test('should parse WhatsApp message intent', () => {
      const intent = skill.parseIntent('Send Rahul a WhatsApp message saying hello');
      assert.notEqual(intent, null);
      assert.equal(intent?.skill, 'whatsapp');
      assert.equal(intent?.action, 'compose');
      assert.equal(intent?.params.contact, 'Rahul');
      assert.equal(intent?.params.message, 'hello');
    });

    test('should parse WhatsApp call intent', () => {
      const intent = skill.parseIntent('Call Rahul on WhatsApp');
      assert.notEqual(intent, null);
      assert.equal(intent?.skill, 'whatsapp');
      assert.equal(intent?.action, 'call');
      assert.equal(intent?.params.contact?.toLowerCase(), 'rahul');
    });

    test('should return limitations', () => {
      const limitations = skill.getLimitations();
      assert.ok(limitations.some((l) => l.includes('Cannot send WhatsApp messages directly')));
      assert.ok(limitations.some((l) => l.includes('Cannot verify message delivery')));
    });

    test('should not support direct execution', () => {
      assert.equal(skill.supportsDirectExecution(), false);
    });

    test('should require app installation', () => {
      assert.equal(skill.requiresAppInstallation(), true);
    });
  });

  describe('DeviceCommandsSkill', () => {
    const skill = new DeviceCommandsSkill();

    test('should parse flashlight intent', () => {
      const intent = skill.parseIntent('Turn on flashlight');
      assert.notEqual(intent, null);
      assert.equal(intent?.skill, 'device_commands');
      assert.equal(intent?.action, 'torch');
      assert.equal(intent?.params.enabled, true);
    });

    test('should parse Wi-Fi intent', () => {
      const intent = skill.parseIntent('Turn off Wi-Fi');
      assert.notEqual(intent, null);
      assert.equal(intent?.skill, 'device_commands');
      assert.equal(intent?.action, 'wifi');
      assert.equal(intent?.params.enabled, false);
    });

    test('should parse battery intent', () => {
      const intent = skill.parseIntent('What is my battery level');
      assert.notEqual(intent, null);
      assert.equal(intent?.skill, 'device_commands');
      assert.equal(intent?.action, 'battery');
    });

    test('should get limitations', () => {
      const limitations = skill.getLimitations();
      assert.ok(limitations.some((l) => l.includes('Wi-Fi, Bluetooth, Mobile Data, and Hotspot cannot be toggled directly')));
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
        assert.ok('id' in health);
        assert.ok('name' in health);
        assert.ok('status' in health);
        assert.ok('isAvailable' in health);
        assert.ok('requiredPermissions' in health);

        if (typeof (skill as any).getHealth === 'function') {
          const enhancedHealth = (skill as any).getHealth();
          assert.ok('capabilities' in enhancedHealth);
          assert.ok('limitations' in enhancedHealth);
          assert.ok('supportsDirectExecution' in enhancedHealth);
        }
      }
    });
  });
});
