(globalThis as any).__DEV__ = false;

import test from 'node:test';
import assert from 'node:assert/strict';
import { DeterministicActionParser } from '../src/engine/agent/DeterministicActionParser';
import { DeviceContextTracker } from '../src/engine/agent/DeviceContextTracker';
import { ActionRiskEvaluator } from '../src/engine/security/ActionRiskEvaluator';

test('Native Android Device Automation Engine', async (t) => {
  DeviceContextTracker.getInstance().clear();

  await t.test('resolves natural language app launch commands to OPEN_APP without LLM', () => {
    const utterances = [
      'Open WhatsApp',
      'Launch WhatsApp',
      'Start WhatsApp',
      'Go to WhatsApp',
      'Open my WhatsApp',
      'hey agent, open WhatsApp',
      'please launch WhatsApp.',
    ];

    for (const utt of utterances) {
      const result = DeterministicActionParser.parse(utt);
      assert.notEqual(result, null);
      assert.equal(result?.action, 'OPEN_APP');
      assert.equal(result?.target?.toLowerCase(), 'whatsapp');
      assert.equal(result?.confidence, 1.0);
    }
  });

  await t.test('resolves Chrome launch variations', () => {
    const utterances = ['Open Chrome', 'Launch Chrome', 'Start Chrome'];
    for (const utt of utterances) {
      const result = DeterministicActionParser.parse(utt);
      assert.notEqual(result, null);
      assert.equal(result?.action, 'OPEN_APP');
      assert.equal(result?.target?.toLowerCase(), 'chrome');
    }
  });

  await t.test('resolves Navigation actions', () => {
    assert.equal(DeterministicActionParser.parse('go back')?.action, 'BACK');
    assert.equal(DeterministicActionParser.parse('back')?.action, 'BACK');
    assert.equal(DeterministicActionParser.parse('go home')?.action, 'HOME');
    assert.equal(DeterministicActionParser.parse('home')?.action, 'HOME');
    assert.equal(DeterministicActionParser.parse('recents')?.action, 'RECENTS');
    assert.equal(DeterministicActionParser.parse('show recents')?.action, 'RECENTS');
  });

  await t.test('resolves Settings categories', () => {
    assert.equal(DeterministicActionParser.parse('open settings')?.action, 'OPEN_SETTINGS');
    assert.equal(DeterministicActionParser.parse('open wifi settings')?.action, 'OPEN_WIFI_SETTINGS');
    assert.equal(DeterministicActionParser.parse('open bluetooth settings')?.action, 'OPEN_BLUETOOTH_SETTINGS');
    assert.equal(DeterministicActionParser.parse('open location settings')?.action, 'OPEN_LOCATION_SETTINGS');
    assert.equal(DeterministicActionParser.parse('open accessibility settings')?.action, 'OPEN_ACCESSIBILITY_SETTINGS');
    assert.equal(DeterministicActionParser.parse('open notification settings')?.action, 'OPEN_NOTIFICATION_SETTINGS');
  });

  await t.test('resolves UI interaction commands', () => {
    const tap = DeterministicActionParser.parse('tap Bluetooth');
    assert.equal(tap?.action, 'UI_CLICK');
    assert.equal(tap?.target, 'Bluetooth');

    const click = DeterministicActionParser.parse('click Submit');
    assert.equal(click?.action, 'UI_CLICK');
    assert.equal(click?.target, 'Submit');

    const scrollDown = DeterministicActionParser.parse('scroll down');
    assert.equal(scrollDown?.action, 'UI_SCROLL');
    assert.equal(scrollDown?.parameters?.direction, 'forward');

    const scrollUp = DeterministicActionParser.parse('scroll up');
    assert.equal(scrollUp?.action, 'UI_SCROLL');
    assert.equal(scrollUp?.parameters?.direction, 'backward');

    const type = DeterministicActionParser.parse('type "hello world" into search');
    assert.equal(type?.action, 'UI_TYPE');
    assert.equal(type?.parameters?.text, 'hello world');
    assert.equal(type?.target, 'search');
  });

  await t.test('resolves "close it" to active foreground application', () => {
    const tracker = DeviceContextTracker.getInstance();
    tracker.setForegroundApp('com.android.chrome', 'Chrome');

    const parsed = DeterministicActionParser.parse('close it');
    assert.notEqual(parsed, null);
    assert.equal(parsed?.action, 'FORCE_STOP_APP');
    assert.equal(parsed?.target, 'Chrome');
  });

  await t.test('resolves ordinal targets like "tap the second one"', () => {
    const tracker = DeviceContextTracker.getInstance();
    tracker.setCandidates(['Wi-Fi Network A', 'Wi-Fi Network B', 'Wi-Fi Network C']);

    const parsed = DeterministicActionParser.parse('tap the second one');
    assert.notEqual(parsed, null);
    assert.equal(parsed?.action, 'UI_CLICK');
    assert.equal(parsed?.target, 'Wi-Fi Network B');
  });

  await t.test('flags FORCE_STOP_APP as requiring confirmation / privileged handling', () => {
    const payload = DeterministicActionParser.parse('close WhatsApp');
    assert.notEqual(payload, null);
    const validated = ActionRiskEvaluator.validateAndSanitize(payload);
    assert.equal(validated?.riskLevel, 'HIGH');
    assert.equal(validated?.requiresConfirmation, true);
    assert.ok(validated?.confirmationPrompt);
  });

  await t.test('marks OPEN_APP and navigation as LOW risk without requiring confirmation', () => {
    const payload = DeterministicActionParser.parse('open WhatsApp');
    const validated = ActionRiskEvaluator.validateAndSanitize(payload);
    assert.equal(validated?.riskLevel, 'LOW');
    assert.equal(validated?.requiresConfirmation, false);
  });

  await t.test('discards arbitrary untrusted commands not in whitelist', () => {
    const bad = { action: 'FORMAT_DISK', target: '/system' };
    const res = ActionRiskEvaluator.validateAndSanitize(bad);
    assert.equal(res, null);
  });

  await t.test('does not misclassify contact commands as generic app launch', () => {
    const parsedContact = DeterministicActionParser.parse('open srimanth contact');
    assert.equal(parsedContact, null);

    const parsedApp = DeterministicActionParser.parse('open contacts');
    assert.equal(parsedApp?.action, 'OPEN_APP');
    assert.equal(parsedApp?.target?.toLowerCase(), 'contacts');
  });
});
