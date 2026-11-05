import test, { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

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
    assert.match(content, /<AppIcon name="sparkles"/, 'ChatMessage should render themed icon avatar');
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
});
