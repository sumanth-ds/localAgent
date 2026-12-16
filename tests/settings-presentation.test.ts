import test, { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  FontSizes,
  FontWeights,
  LineHeights,
  LetterSpacings,
  SettingsTypography,
  ChatTypography,
  VoiceTypography,
  HistoryTypography,
  Typography,
} from '../src/constants/Typography';

describe('Presentation & Configuration Integrity', () => {
  it('app.json has white background configured for adaptiveIcon', () => {
    const raw = fs.readFileSync('app.json', 'utf8');
    const parsed = JSON.parse(raw);
    assert.equal(parsed.expo.android.adaptiveIcon.backgroundColor, '#FFFFFF');
  });

  it('android colors.xml defines iconBackground as #FFFFFF', () => {
    const raw = fs.readFileSync('android/app/src/main/res/values/colors.xml', 'utf8');
    assert.match(raw, /<color name="iconBackground">#FFFFFF<\/color>/i);
  });

  it('required icon assets exist and have valid PNG headers', () => {
    const iconFiles = ['assets/icon.png', 'assets/adaptive-icon.png', 'assets/assistant-icon.png'];
    for (const f of iconFiles) {
      assert.ok(fs.existsSync(f), `File ${f} must exist`);
      const buf = fs.readFileSync(f);
      // PNG header: 89 50 4E 47 0D 0A 1A 0A
      assert.equal(buf[0], 0x89);
      assert.equal(buf[1], 0x50);
      assert.equal(buf[2], 0x4e);
      assert.equal(buf[3], 0x47);
    }
  });

  it('old unused icons have been completely removed', () => {
    const oldIcons = ['assets/k_logo.png', 'assets/k_logo_transparent.png', 'assets/kvoice.png'];
    for (const f of oldIcons) {
      assert.equal(fs.existsSync(f), false, `Old file ${f} must not exist`);
    }
  });

  it('ChatMessage component does not use image avatar for assistant messages', () => {
    const content = fs.readFileSync('src/presentation/components/ChatMessage.tsx', 'utf8');
    assert.equal(content.includes('ASSISTANT_ICON_IMG'), false, 'ChatMessage must not import ASSISTANT_ICON_IMG');
    assert.match(content, /<AppIcon name="sparkles"/, 'ChatMessage should render the brain icon avatar');
  });

  it('Voice visualizer and KVoiceOrb have assistant icon integrated', () => {
    const visualizer = fs.readFileSync('src/presentation/components/VoiceVisualizer.tsx', 'utf8');
    assert.ok(visualizer.includes('assistant-icon.png'), 'VoiceVisualizer must use assistant-icon.png');

    const orb = fs.readFileSync('src/presentation/components/KVoiceOrb.tsx', 'utf8');
    assert.ok(orb.includes('assistant-icon.png'), 'KVoiceOrb must use assistant-icon.png');
  });

  it('Settings landing screen removed descriptions from rows', () => {
    const settingsLanding = fs.readFileSync('src/presentation/screens/settings/SettingsLandingScreen.tsx', 'utf8');
    assert.equal(
      settingsLanding.includes('description={item.description}'),
      false,
      'SettingsLandingScreen must not pass description to SettingsRow'
    );
  });

  it('SkillCardRow removed description text', () => {
    const cardRow = fs.readFileSync('src/presentation/screens/skills/components/SkillCardRow.tsx', 'utf8');
    assert.equal(
      cardRow.includes('{skill.description}'),
      false,
      'SkillCardRow must not render skill description'
    );
  });

  it('Single canonical file defines font parameters and presets', () => {
    // Verifies the single file src/constants/typography.ts
    assert.ok(FontSizes.md === 15, 'FontSizes.md must be 15');
    assert.ok(FontSizes.xxl === 20, 'FontSizes.xxl must be 20');
    assert.ok(FontWeights.semibold === '600', 'FontWeights.semibold must be 600');
    assert.ok(FontWeights.bold === '700', 'FontWeights.bold must be 700');
    assert.ok(LineHeights.md === 22, 'LineHeights.md must be 22');
    assert.ok(SettingsTypography.screenTitle.fontSize === 20, 'screenTitle font size must be 20');
    assert.ok(SettingsTypography.rowTitle.fontSize === 15, 'rowTitle font size must be 15');
    assert.ok(SettingsTypography.rowSubtitle.fontSize === 13, 'rowSubtitle font size must be 13');
    assert.ok(SettingsTypography.actionText.fontSize === 13, 'actionText font size must be 13');
  });

  it('Settings sub-pages use the unified modular SettingsTypography across the app', () => {
    const subpages = [
      'src/presentation/screens/settings/SettingsList.tsx',
      'src/presentation/screens/settings/SettingsHeader.tsx',
      'src/presentation/screens/settings/AboutSettingsScreen.tsx',
      'src/presentation/screens/settings/GeneralSettingsScreen.tsx',
      'src/presentation/screens/settings/PerformanceSettingsScreen.tsx',
      'src/presentation/screens/settings/BackendDownloadScreen.tsx',
      'src/presentation/screens/settings/AppearanceSettingsScreen.tsx',
      'src/presentation/screens/settings/AppPermissionsSettingsScreen.tsx',
      'src/presentation/screens/settings/ModelHealthScreen.tsx',
    ];

    for (const file of subpages) {
      assert.ok(fs.existsSync(file), `File ${file} must exist`);
      const content = fs.readFileSync(file, 'utf8');
      assert.ok(
        content.includes('SettingsTypography'),
        `${file} must use unified SettingsTypography`
      );
    }
  });

  it('Chatbot, Voice, and History screens use unified canonical typography from single source', () => {
    // Chat components
    const chatMsg = fs.readFileSync('src/presentation/components/ChatMessage.tsx', 'utf8');
    assert.ok(chatMsg.includes('ChatTypography'), 'ChatMessage must use ChatTypography');
    assert.ok(chatMsg.includes('FontSizes'), 'ChatMessage must use FontSizes');

    const chatDrawer = fs.readFileSync('src/presentation/components/ChatHistoryDrawer.tsx', 'utf8');
    assert.ok(chatDrawer.includes('HistoryTypography'), 'ChatHistoryDrawer must use HistoryTypography');
    assert.ok(chatDrawer.includes('FontSizes'), 'ChatHistoryDrawer must use FontSizes');

    // Voice components
    const voiceScreen = fs.readFileSync('src/features/voice/screens/HomeScreen.tsx', 'utf8');
    assert.ok(voiceScreen.includes('FontFamily'), 'HomeScreen must use canonical font tokens');
    assert.ok(voiceScreen.includes('FontSizes'), 'HomeScreen must use canonical size tokens');

    const voiceCard = fs.readFileSync('src/features/voice/components/LiveTranscriptionCard.tsx', 'utf8');
    assert.ok(voiceCard.includes('VoiceTypography'), 'LiveTranscriptionCard must use VoiceTypography');
    assert.ok(voiceCard.includes('FontSizes'), 'LiveTranscriptionCard must use FontSizes');

    const voiceBanner = fs.readFileSync('src/presentation/components/VoiceStatusBanner.tsx', 'utf8');
    assert.ok(voiceBanner.includes('VoiceTypography'), 'VoiceStatusBanner must use VoiceTypography');

    // Shared inputs & cards
    const inputBox = fs.readFileSync('src/shared/ui/Input/ChatGPTInputBox.tsx', 'utf8');
    assert.ok(inputBox.includes('FontSizes'), 'ChatGPTInputBox must use FontSizes');

    const actionCard = fs.readFileSync('src/presentation/components/AgentActionCard.tsx', 'utf8');
    assert.ok(actionCard.includes('FontSizes'), 'AgentActionCard must use FontSizes');
  });

  it('Floating icon overlay permission is declared while background wake-word services remain removed', () => {
    const manifest = fs.readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
    assert.equal(
      manifest.includes('android.permission.SYSTEM_ALERT_WINDOW'),
      true,
      'SYSTEM_ALERT_WINDOW is required for Kyvanta global floating icon'
    );
    assert.equal(
      manifest.includes('expo.modules.voiceservice.VoiceForegroundService'),
      false,
      'VoiceForegroundService must not be duplicated in app main manifest'
    );

    const appJson = fs.readFileSync('app.json', 'utf8');
    assert.equal(
      appJson.includes('withVoiceAgentService'),
      false,
      'withVoiceAgentService plugin must be removed from app.json'
    );
  });

  it('AI Skills Hub screen has search bar and filter chips removed', () => {
    const skillsHub = fs.readFileSync('src/presentation/screens/skills/SkillsHubScreen.tsx', 'utf8');
    assert.equal(skillsHub.includes('styles.searchBar'), false, 'searchBar must be removed');
    assert.equal(skillsHub.includes('styles.filterChipScroll'), false, 'filterChipScroll must be removed');
  });

  it('Phone call handler and intent parser extract speakerphone and enable direct calls', async () => {
    const { IntentRouter } = await import('../src/engine/agent/IntentRouter');
    const router = IntentRouter.getInstance();

    const standardCall = router.parseIntent('call Alice');
    assert.ok(standardCall?.actionPayload);
    assert.equal(standardCall.actionPayload.app, 'phone');
    assert.equal(standardCall.actionPayload.details.contact, 'Alice');
    assert.equal(standardCall.actionPayload.details.speaker, false);

    const speakerCall = router.parseIntent('call on speaker Bob');
    assert.ok(speakerCall?.actionPayload);
    assert.equal(speakerCall.actionPayload.app, 'phone');
    assert.equal(speakerCall.actionPayload.details.contact, 'Bob');
    assert.equal(speakerCall.actionPayload.details.speaker, true);

    const speakerCall2 = router.parseIntent('call Charlie on speakerphone');
    assert.ok(speakerCall2?.actionPayload);
    assert.equal(speakerCall2.actionPayload.app, 'phone');
    assert.equal(speakerCall2.actionPayload.details.contact, 'Charlie');
    assert.equal(speakerCall2.actionPayload.details.speaker, true);
  });

  it('Device commands skill covers wifi, hotspot, mobile_data, and bluetooth with fallbacks', async () => {
    const { DeviceCommandsSkill } = await import('../src/engine/skills/DeviceCommandsSkill');
    const skill = new DeviceCommandsSkill();

    for (const action of ['wifi', 'hotspot', 'mobile_data', 'bluetooth']) {
      const res = await (skill as any).handleAction(action, { enabled: true }, {
        sessionId: 'test',
        timestamp: Date.now(),
        isConfirmedByUser: false,
      });
      assert.ok(res.success, `Action ${action} should report success with settings guidance`);
      assert.ok(res.message.toLowerCase().includes('opened') || res.message.toLowerCase().includes('settings'));
    }
  });

  it('No mock data in production coding files under src', () => {
    const checkDir = (dir: string) => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          checkDir(fullPath);
        } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
          const content = fs.readFileSync(fullPath, 'utf8');
          // Verify no mockOutput variables or mock-session IDs in production files
          assert.equal(
            content.includes('mockOutput'),
            false,
            `File ${fullPath} must not contain mockOutput variable`
          );
          assert.equal(
            content.includes('mock-session-'),
            false,
            `File ${fullPath} must not contain mock-session- prefix`
          );
        }
      }
    };

    checkDir('src');
  });

  it('SettingsLandingScreen does not duplicate Privacy & Data Vault or About sub-items', () => {
    const landing = fs.readFileSync('src/presentation/screens/settings/SettingsLandingScreen.tsx', 'utf8');
    for (const duplicateKey of ["key: 'audit-log'", "key: 'app-lock'", "key: 'app-permissions'", "key: 'app-update'"]) {
      assert.equal(
        landing.includes(duplicateKey),
        false,
        `SettingsLandingScreen must not duplicate ${duplicateKey}`
      );
    }
  });

  it('AppUpdateScreen does not show Delete APK action for completed downloads', () => {
    const appUpdate = fs.readFileSync('src/presentation/screens/settings/AppUpdateScreen.tsx', 'utf8');
    assert.equal(
      appUpdate.includes('label="Delete APK"'),
      false,
      'AppUpdateScreen must not render Delete APK button on completed downloads'
    );
  });

  it('SpeechSettingsScreen hydrates SpeechModelRepository and distinguishes Download vs Use', () => {
    const speech = fs.readFileSync('src/features/voice/screens/SpeechSettingsScreen.tsx', 'utf8');
    assert.ok(speech.includes('installedModels'), 'SpeechSettingsScreen must track installedModels');
    assert.ok(speech.includes("'Download'"), 'SpeechSettingsScreen must show Download for uninstalled models');
    assert.ok(speech.includes("'Use'"), 'SpeechSettingsScreen must show Use for installed models');
    assert.equal(
      speech.includes('title="Global Assistant Orb"'),
      false,
      'SpeechSettingsScreen must not duplicate Global Assistant Orb section'
    );
  });

  it('AI Brain, Speech & Audio, and Floating Assistant have clear non-overlapping roles', () => {
    const landing = fs.readFileSync('src/presentation/screens/settings/SettingsLandingScreen.tsx', 'utf8');
    assert.ok(landing.includes("title: 'AI Brain'"), 'SettingsLandingScreen must use AI Brain');
    assert.ok(landing.includes("title: 'Speech & Audio'"), 'SettingsLandingScreen must use Speech & Audio');
    assert.ok(landing.includes("title: 'Floating Assistant'"), 'SettingsLandingScreen must use Floating Assistant');

    const llm = fs.readFileSync('src/presentation/screens/settings/LLMModelSettingsScreen.tsx', 'utf8');
    assert.ok(llm.includes('title="AI Brain"'), 'LLMModelSettingsScreen must be titled AI Brain');
    assert.ok(llm.includes('Advanced Tuning'), 'LLMModelSettingsScreen must have collapsible Advanced Tuning');

    const floating = fs.readFileSync('src/presentation/screens/settings/GeneralSettingsScreen.tsx', 'utf8');
    assert.ok(floating.includes('title="Floating Assistant"'), 'GeneralSettingsScreen must be titled Floating Assistant');
    assert.equal(
      floating.includes('Microphone & Sound Settings'),
      false,
      'GeneralSettingsScreen must not duplicate Microphone & Sound Settings'
    );
  });
});
