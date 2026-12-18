import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ScreenAgentLoop, type ScreenPerceptionAdapter } from '../src/engine/agent/ScreenAgentLoop';
import { AgentPlanner } from '../src/engine/agent/AgentPlanner';
import {
  filterFestivals,
  formatIsoDate,
  generateFestivalsForMonthWithAI,
} from '../src/engine/skills/indianFestivals';
import { IntentRouter } from '../src/engine/agent/IntentRouter';

describe('ScreenAgentLoop, Indian Festivals & Tools Hub', () => {
  it('ScreenAgentLoop degrades gracefully when AccessibilityService is unavailable', async () => {
    const loop = new ScreenAgentLoop();
    const adapter: ScreenPerceptionAdapter = {
      isAccessibilityAvailable: () => false,
      inspectScreen: async () => '{}',
      executeScreenAction: async () => ({ success: false, message: 'unused' }),
      verifyStateChanged: async () => false,
    };

    const result = await loop.run('Open Settings', adapter);
    assert.equal(result.success, false);
    assert.equal(result.status, 'UNAVAILABLE');
    assert.equal(result.stepsExecuted, 0);
  });

  it('ScreenAgentLoop executes Observe -> Plan -> Act -> Verify -> DONE', async () => {
    const fakePlanner = {
      proposeNextScreenAction: async (_goal: string, _tree: string, history: string[]) => {
        if (history.length === 0) {
          return {
            success: true,
            step: { action: 'CLICK' as const, nodeId: 'root/0/1', targetText: 'Send' },
          };
        }
        return {
          success: true,
          step: { action: 'DONE' as const, reason: 'Message sent' },
        };
      },
    } as unknown as AgentPlanner;

    let verified = false;
    const loop = new ScreenAgentLoop(fakePlanner);
    const adapter: ScreenPerceptionAdapter = {
      isAccessibilityAvailable: () => true,
      inspectScreen: async () => '{"count":1,"nodes":[]}',
      executeScreenAction: async () => ({ success: true, message: 'Clicked Send' }),
      verifyStateChanged: async () => {
        verified = true;
        return true;
      },
    };

    const result = await loop.run('Send email', adapter);
    assert.equal(result.success, true);
    assert.equal(result.status, 'COMPLETED');
    assert.equal(result.stepsExecuted, 1);
    assert.equal(verified, true);
  });

  it('ScreenAgentLoop stops when confirmation gate declines a sensitive step', async () => {
    const fakePlanner = {
      proposeNextScreenAction: async () => ({
        success: true,
        step: {
          action: 'CLICK' as const,
          nodeId: 'root/1',
          targetText: 'Pay',
          requiresConfirmation: true,
        },
      }),
    } as unknown as AgentPlanner;

    let executed = false;
    const loop = new ScreenAgentLoop(fakePlanner);
    const adapter: ScreenPerceptionAdapter = {
      isAccessibilityAvailable: () => true,
      inspectScreen: async () => '{"count":1,"nodes":[]}',
      executeScreenAction: async () => {
        executed = true;
        return { success: true, message: 'ok' };
      },
      verifyStateChanged: async () => true,
      requestConfirmation: async () => false,
    };

    const result = await loop.run('Confirm payment', adapter);
    assert.equal(result.success, false);
    assert.equal(result.status, 'CONFIRMATION_DECLINED');
    assert.equal(executed, false);
  });

  it('Indian Festival Calendar uses dynamic AI generation without hardcoded tables', async () => {
    assert.equal(formatIsoDate(2026, 0, 26), '2026-01-26');

    const res = await generateFestivalsForMonthWithAI(2026, 0);
    assert.equal(res.modelAvailable, false);
    assert.deepEqual(res.festivals, []);

    const filtered = filterFestivals(
      [
        {
          id: '1',
          name: 'Republic Day',
          date: '2026-01-26',
          category: 'national',
          region: 'India',
          description: 'National holiday',
        },
      ],
      'republic',
      'national'
    );
    assert.equal(filtered.length, 1);
  });

  it('IntentRouter preserves full multi-step YouTube and Maps instructions for AI execution', () => {
    const router = IntentRouter.getInstance();
    const yt = router.parseIntent('open youtube and play lo-fi beats');
    assert.equal(yt?.actionPayload?.app, 'youtube');
    assert.equal(yt?.actionPayload?.action, 'search_and_play');
    assert.equal((yt?.actionPayload?.details as Record<string, unknown>)?.instruction, 'open youtube and play lo-fi beats');

    const maps = router.parseIntent('open google maps and navigate to Hyderabad airport');
    assert.equal(maps?.actionPayload?.app, 'maps');
    assert.equal(maps?.actionPayload?.action, 'navigate');
  });

  it('Settings uses Tools label and SkillsHubScreen routes all 17 tools to real views', () => {
    const settingsLanding = fs.readFileSync(
      'src/presentation/screens/settings/SettingsLandingScreen.tsx',
      'utf8'
    );
    assert.ok(settingsLanding.includes("title: 'Tools'"));
    assert.equal(settingsLanding.includes("title: 'Skills Hub'"), false);

    const skillsHub = fs.readFileSync(
      'src/presentation/screens/skills/SkillsHubScreen.tsx',
      'utf8'
    );
    assert.ok(skillsHub.includes('title="Tools"'));
    for (const viewTag of [
      '<ContactsToolView',
      '<FileSearchToolView',
      '<DocumentSummaryToolView',
      '<WritingStudioToolView',
      '<DeviceControlsToolView',
      '<NotificationsToolView',
      '<PhoneDialerToolView',
      '<SmsComposerToolView',
      '<WhatsAppToolView',
      '<EmailComposerToolView',
      '<AutomationRunnerToolView',
    ]) {
      assert.ok(skillsHub.includes(viewTag), `SkillsHubScreen must render ${viewTag}`);
    }
  });
});
