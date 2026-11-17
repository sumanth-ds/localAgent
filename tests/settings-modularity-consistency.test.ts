import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DarkTheme, LightTheme } from '../src/shared/theme/colors';
import {
  formatBytes,
  getSemanticToneColors,
  getSwitchColors,
  withAlpha,
} from '../src/presentation/screens/settings/themeHelpers';
import {
  AUDIT_FILTER_OPTIONS,
  buildAuditSummaryReport,
  getAuditEventMeta,
} from '../src/presentation/screens/settings/audit/auditEventMeta';
import {
  formatBytesToMB,
  getNetworkActivityMeta,
} from '../src/presentation/screens/settings/network/networkActivityMeta';

function collectTsxFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsxFiles(fullPath));
    } else if (entry.name.endsWith('.tsx')) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('Settings Modularity & UI Consistency', () => {
  describe('themeHelpers module', () => {
    it('withAlpha converts 6-digit and 3-digit hex colors to rgba', () => {
      assert.equal(withAlpha('#10B981', 0.14), 'rgba(16, 185, 129, 0.14)');
      assert.equal(withAlpha('#FFF', 0.5), 'rgba(255, 255, 255, 0.5)');
      assert.equal(withAlpha('transparent', 0.5), 'transparent');
    });

    it('getSemanticToneColors maps every tone strictly to active theme palette', () => {
      for (const theme of [LightTheme, DarkTheme]) {
        const primary = getSemanticToneColors(theme, 'primary');
        assert.equal(primary.text, theme.accentPrimary);
        assert.equal(primary.background, theme.activeTabBg);

        const secondary = getSemanticToneColors(theme, 'secondary');
        assert.equal(secondary.text, theme.accentSecondary);

        const warning = getSemanticToneColors(theme, 'warning');
        assert.equal(warning.text, theme.accentWarning);

        const danger = getSemanticToneColors(theme, 'danger');
        assert.equal(danger.text, theme.accentDanger);

        const neutral = getSemanticToneColors(theme, 'neutral');
        assert.equal(neutral.text, theme.textSecondary);
        assert.equal(neutral.background, theme.chipBg);
      }
    });

    it('getSwitchColors derives thumb and track colors from active theme', () => {
      const darkSwitch = getSwitchColors(DarkTheme);
      assert.equal(darkSwitch.thumbColor, DarkTheme.primaryActionText);
      assert.equal(darkSwitch.trackColor.false, DarkTheme.border);
      assert.equal(darkSwitch.trackColor.true, DarkTheme.accentPrimary);

      const lightSwitch = getSwitchColors(LightTheme);
      assert.equal(lightSwitch.thumbColor, LightTheme.primaryActionText);
      assert.equal(lightSwitch.trackColor.false, LightTheme.border);
      assert.equal(lightSwitch.trackColor.true, LightTheme.accentPrimary);
    });

    it('formatBytes formats byte sizes cleanly', () => {
      assert.equal(formatBytes(0), '0 B');
      assert.equal(formatBytes(512), '512 B');
      assert.equal(formatBytes(1536), '1.5 KB');
      assert.equal(formatBytes(1024 * 1024 * 2), '2.00 MB');
      assert.equal(formatBytes(1024 * 1024 * 1024 * 1.5), '1.50 GB');
    });
  });

  describe('auditEventMeta module', () => {
    it('maps all audit event types to consistent semantic tones and icons', () => {
      assert.equal(AUDIT_FILTER_OPTIONS.length, 5);
      assert.equal(getAuditEventMeta('MIC_ACCESS').tone, 'secondary');
      assert.equal(getAuditEventMeta('WAKE_WORD').tone, 'warning');
      assert.equal(getAuditEventMeta('SECURITY_VIOLATION').tone, 'danger');
      assert.equal(getAuditEventMeta('VOICE_SESSION').category, 'VOICE');
      assert.equal(getAuditEventMeta('TOOL_EXEC').category, 'TOOLS');
      assert.equal(getAuditEventMeta('MEMORY_READ').category, 'MEMORY');
      assert.equal(getAuditEventMeta('NETWORK_BLOCKED').category, 'SECURITY');
    });

    it('buildAuditSummaryReport formats offline status and event lines', () => {
      const report = buildAuditSummaryReport(
        [
          {
            id: 'ev-1',
            type: 'NETWORK_BLOCKED',
            timestamp: 1700000000000,
            description: 'Blocked outbound call',
          },
        ],
        null
      );
      assert.ok(report.includes('PRIVACY & AUDIT SUMMARY'));
      assert.ok(report.includes('0 bytes (Offline)'));
      assert.ok(report.includes('Network Egress Blocked: Blocked outbound call'));
    });
  });

  describe('networkActivityMeta module', () => {
    it('maps activity types to icons and semantic tones without hardcoded colors', () => {
      assert.deepEqual(getNetworkActivityMeta('download'), { icon: 'hard-drive', tone: 'primary' });
      assert.deepEqual(getNetworkActivityMeta('upload'), { icon: 'send', tone: 'secondary' });
      assert.deepEqual(getNetworkActivityMeta('api_call'), { icon: 'globe', tone: 'warning' });
      assert.deepEqual(getNetworkActivityMeta('sync'), { icon: 'refresh', tone: 'primary' });
      assert.deepEqual(getNetworkActivityMeta('unknown'), { icon: 'activity', tone: 'neutral' });
    });

    it('formatBytesToMB formats bytes safely', () => {
      assert.equal(formatBytesToMB(0), '0.00 MB');
      assert.equal(formatBytesToMB(-100), '0.00 MB');
      assert.equal(formatBytesToMB(1024 * 1024 * 2.5), '2.50 MB');
    });
  });

  describe('All settings pages UI consistency', () => {
    it('no settings TSX file contains hardcoded hex or rgba colors', () => {
      const settingsFiles = [
        ...collectTsxFiles('src/presentation/screens/settings'),
        'src/features/voice/screens/SpeechSettingsScreen.tsx',
        'src/features/voice/screens/ModelManagerScreen.tsx',
      ];

      for (const file of settingsFiles) {
        const content = fs.readFileSync(file, 'utf8');
        const hexMatches = content.match(/#[0-9a-fA-F]{3,8}/g) ?? [];
        const rgbaMatches = content.match(/rgba?\([^)]+\)/g) ?? [];
        assert.deepEqual(
          hexMatches,
          [],
          `${file} must not contain hardcoded hex colors (found: ${hexMatches.join(', ')})`
        );
        assert.deepEqual(
          rgbaMatches,
          [],
          `${file} must not contain hardcoded rgb/rgba colors (found: ${rgbaMatches.join(', ')})`
        );
      }
    });

    it('reusable settings components barrel exports all shared primitives', () => {
      const barrel = fs.readFileSync('src/presentation/screens/settings/components/index.ts', 'utf8');
      for (const symbol of [
        'SettingsSwitch',
        'SettingsStatusBadge',
        'SettingsSegmentedControl',
        'SettingsButton',
        'SettingsProgressBar',
        'SettingsEmptyState',
        'SettingsPageLayout',
      ]) {
        assert.ok(barrel.includes(symbol), `components/index.ts must export ${symbol}`);
      }
    });
  });

  describe('Clean Architecture layer isolation', () => {
    it('src/constants/DesignTokens.ts has zero imports from application state stores', () => {
      const designTokensContent = fs.readFileSync('src/constants/DesignTokens.ts', 'utf8');
      assert.equal(
        /from\s+['"][^'"]*state\//.test(designTokensContent),
        false,
        'src/constants/DesignTokens.ts must have zero imports from state stores'
      );
      assert.equal(
        designTokensContent.includes('useTheme'),
        false,
        'src/constants/DesignTokens.ts must not export reactive useTheme hook'
      );
    });

    it('src/features/settings/index.ts does not re-export Presentation screens', () => {
      const barrelContent = fs.readFileSync('src/features/settings/index.ts', 'utf8');
      assert.equal(
        /export\s+.*\s+from\s+['"][^'"]*presentation\/screens/.test(barrelContent),
        false,
        'src/features/settings barrel must not re-export Presentation layer screens'
      );
    });

    it('AppNavigator does not directly execute AIOrchestrator model inference', () => {
      const navigatorContent = fs.readFileSync('src/presentation/navigation/AppNavigator.tsx', 'utf8');
      assert.equal(
        navigatorContent.includes('new AIOrchestrator'),
        false,
        'AppNavigator must not instantiate AIOrchestrator directly'
      );
      assert.ok(
        navigatorContent.includes('OverlayCoordinatorService'),
        'AppNavigator must delegate overlay query management to OverlayCoordinatorService'
      );
    });

    it('AppNavigator has zero direct imports from Native Platform modules (modules/*)', () => {
      const navigatorContent = fs.readFileSync('src/presentation/navigation/AppNavigator.tsx', 'utf8');
      assert.equal(
        /from\s+['"][^'"]*modules\//.test(navigatorContent),
        false,
        'AppNavigator must not import directly from native modules (Layer 1 presentation isolation)'
      );
    });

    it('Zero presentation components or screens import directly from native modules (modules/*)', () => {
      const presentationFiles = collectTsxFiles('src/presentation');
      for (const file of presentationFiles) {
        const content = fs.readFileSync(file, 'utf8');
        const moduleMatches = content.match(/from\s+['"][^'"]*modules\/[^'"]*['"]/g) ?? [];
        assert.deepEqual(
          moduleMatches,
          [],
          `${file} must not directly import native platform modules (found: ${moduleMatches.join(', ')})`
        );
      }
    });

    it('SherpaSpeechEngine does not import concrete NativeSpeechEngine (Cycle 1 decoupling)', () => {
      const sherpaContent = fs.readFileSync('src/engine/voice/SherpaSpeechEngine.ts', 'utf8');
      assert.equal(
        /from\s+['"][^'"]*NativeSpeechEngine['"]/.test(sherpaContent),
        false,
        'SherpaSpeechEngine must not import from NativeSpeechEngine'
      );
    });

    it('LocalConversationRepository does not import useConversationStore (Cycle 2 decoupling)', () => {
      const repoContent = fs.readFileSync('src/engine/storage/LocalConversationRepository.ts', 'utf8');
      assert.equal(
        /from\s+['"][^'"]*useConversationStore['"]/.test(repoContent),
        false,
        'LocalConversationRepository must not import from useConversationStore'
      );
    });
  });
});
