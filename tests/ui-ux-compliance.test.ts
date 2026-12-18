import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DarkTheme, LightTheme, brandColors } from '../src/shared/theme/colors';
import { DesignTokens } from '../src/shared/theme/tokens';
import { isHistoryDrawerOpenSwipe } from '../src/presentation/navigation/swipeMath';
import { buildToolDisplayMetadata } from '../src/engine/tools/ToolDisplayMetadata';
import {
  resolveConfirmationRequirement,
  mapTargetToConfirmationCategory,
} from '../src/engine/security/ConfirmationPolicy';
import { useAgentActionStore } from '../src/state/useAgentActionStore';

describe('UI/UX Design System, Accessibility & Touch Target Audit Compliance', () => {
  describe('Chat history drawer and sensitive tool details', () => {
    it('opens history only for a rightward horizontal swipe starting at the left edge', () => {
      assert.equal(isHistoryDrawerOpenSwipe(64, 2, 12), true);
      assert.equal(isHistoryDrawerOpenSwipe(64, 2, 40), false);
      assert.equal(isHistoryDrawerOpenSwipe(-64, 2, 12), false);
      assert.equal(isHistoryDrawerOpenSwipe(64, 50, 12), false);
    });

    it('renders concise wrapped prompt suggestion chips in the empty chat state', () => {
      const emptyState = fs.readFileSync(
        'src/features/chat/components/PromptSuggestions.tsx',
        'utf8'
      );
      assert.ok(emptyState.includes('How can I help you today?'));
      assert.ok(emptyState.includes('What can you do?'));
      assert.ok(emptyState.includes('Explain machine learning'));
      assert.ok(emptyState.includes('Tell me a tech fact'));
    });

    it('keeps microphone toggle feedback silent', () => {
      const hook = fs.readFileSync('src/features/voice/hooks/useVoiceAssistant.ts', 'utf8');
      const orb = fs.readFileSync('src/features/voice/components/InteractiveVoiceOrb.tsx', 'utf8');
      const controller = fs.readFileSync('src/engine/voice/VoiceSessionController.ts', 'utf8');
      const screen = fs.readFileSync('src/features/voice/screens/HomeScreen.tsx', 'utf8');
      const chatConversation = fs.readFileSync(
        'src/features/chat/hooks/useChatConversation.ts',
        'utf8'
      );
      const deviceToggle = fs.readFileSync(
        'src/presentation/components/DeviceToggleCard.tsx',
        'utf8'
      );

      assert.equal(hook.includes('expo-haptics'), false);
      assert.equal(orb.includes('expo-haptics'), false);
      assert.equal(screen.includes('expo-haptics'), false);
      assert.equal(controller.includes('playAttentionEarcon'), false);
      assert.equal(chatConversation.includes('expo-haptics'), false);
      assert.equal(chatConversation.includes('Vibration.vibrate'), false);
      assert.equal(deviceToggle.includes('expo-haptics'), false);
    });

    it('uses an orb-focused voice stage while preserving the spoken-word highlight', () => {
      const screen = fs.readFileSync('src/features/voice/screens/HomeScreen.tsx', 'utf8');
      const orb = fs.readFileSync('src/features/voice/components/InteractiveVoiceOrb.tsx', 'utf8');

      assert.ok(screen.includes('Voice Assistant'));
      assert.ok(screen.includes("Say 'Hey Agent' or tap the orb to talk."));
      assert.ok(screen.includes('DesignTokens.orb.palette'));
      assert.equal(screen.includes('quickChip'), false);
      assert.ok(screen.includes('<HighlightedTTSCard'));
      assert.equal(screen.includes('<SiriAudioWaveRibbon'), false);
      assert.ok(orb.includes('accessibilityHint'));
      assert.equal(orb.includes('outerAura'), false);
      assert.equal(orb.includes('statusRow'), false);
    });

    it('includes private contact, phone, status, duration, and last-call details in interactive call metadata', () => {
      const metadata = buildToolDisplayMetadata(
        {
          id: 'tool-call-test',
          toolName: 'phone_call',
          parameters: {},
          status: 'success',
          securityTier: 3,
          executedAt: 1_700_000_000_000,
        },
        { contact: 'Avery', phoneNumber: '+15551234567' },
        { data: { callInitiated: true, callStatus: 'completed', durationSeconds: 85 } }
      );

      assert.equal(metadata.contactName, 'Avery');
      assert.equal(metadata.phoneNumber, '+15551234567');
      assert.equal(metadata.lastCalledAt, 1_700_000_000_000);
      assert.equal(metadata.callStatus, 'Completed');
      assert.equal(metadata.callDurationSeconds, 85);
      assert.ok(metadata.details?.some((d) => d.label === 'Duration' && d.value === '1m 25s'));
      assert.equal(metadata.actions[0]?.type, 'call');
      assert.equal(metadata.actions[0]?.lastCalledAt, metadata.lastCalledAt);
    });

    it('resolves global action confirmation settings and per-category overrides consistently', () => {
      const defaultOverrides = {
        phone: 'GLOBAL' as const,
        sms: 'GLOBAL' as const,
        whatsapp: 'GLOBAL' as const,
        other: 'GLOBAL' as const,
      };

      assert.equal(mapTargetToConfirmationCategory('phone_call'), 'phone');
      assert.equal(mapTargetToConfirmationCategory('sms'), 'sms');
      assert.equal(mapTargetToConfirmationCategory('whatsapp'), 'whatsapp');
      assert.equal(mapTargetToConfirmationCategory('calendar'), 'other');

      // Master ON + GLOBAL -> requires confirmation
      assert.equal(
        resolveConfirmationRequirement({
          category: 'phone',
          settings: { masterEnabled: true, overrides: defaultOverrides },
        }),
        true
      );

      // Master OFF + GLOBAL -> executes directly without confirmation
      assert.equal(
        resolveConfirmationRequirement({
          category: 'phone',
          settings: { masterEnabled: false, overrides: defaultOverrides },
        }),
        false
      );

      // Master OFF + ALWAYS_ASK override -> still requires confirmation
      assert.equal(
        resolveConfirmationRequirement({
          category: 'phone',
          settings: {
            masterEnabled: false,
            overrides: { ...defaultOverrides, phone: 'ALWAYS_ASK' },
          },
        }),
        true
      );

      // Master ON + AUTO_EXECUTE override -> executes directly
      assert.equal(
        resolveConfirmationRequirement({
          category: 'sms',
          settings: {
            masterEnabled: true,
            overrides: { ...defaultOverrides, sms: 'AUTO_EXECUTE' },
          },
        }),
        false
      );
    });

    it('prevents duplicate concurrent execution and records CANCELLED state on cancel', async () => {
      const store = useAgentActionStore.getState();
      const action = {
        id: 'act-dup-test',
        app: 'phone' as const,
        action: 'call',
        title: 'Call · Avery',
        details: { contact: 'Avery', phone: '+15551234567' },
        riskLevel: 'high' as const,
        state: 'CONFIRMATION_REQUIRED' as const,
        requiresConfirmation: true,
        createdAt: Date.now(),
      };

      let execCount = 0;
      let resolveExec!: (val: { success: boolean; message: string }) => void;
      const slowExecutor = () =>
        new Promise<{ success: boolean; message: string }>((res) => {
          execCount++;
          resolveExec = res;
        });

      const firstRun = store.executeDirectAction(action, slowExecutor);
      const secondRun = await store.executeDirectAction(action, slowExecutor);
      assert.equal(secondRun.success, false);
      assert.equal(execCount, 1);

      resolveExec({ success: true, message: 'Call placed' });
      const firstResult = await firstRun;
      assert.equal(firstResult.success, true);

      store.setPendingAction({ ...action, id: 'act-cancel-test' });
      store.cancelPendingAction('act-cancel-test');
      const latest = useAgentActionStore.getState().actionHistory[0];
      assert.equal(latest?.id, 'act-cancel-test');
      assert.equal(latest?.state, 'CANCELLED');
    });
  });

  describe('AUDIT-UI-001: Strict Design System & Centralized Brand Tokens', () => {
    it('brandColors defines all 8 core application brand tokens', () => {
      const requiredBrands = [
        'youtube',
        'whatsapp',
        'telegram',
        'google',
        'music',
        'maps',
        'phone',
        'sms',
      ] as const;

      for (const brand of requiredBrands) {
        assert.ok(brandColors[brand], `brandColors must define token for ${brand}`);
        assert.match(
          brandColors[brand],
          /^#[0-9A-Fa-f]{6}$/,
          `${brand} must be a valid 6-digit hex color`
        );
      }
    });

    it('DesignTokens exposes brandColors under DesignTokens.brand', () => {
      assert.ok(DesignTokens.brand, 'DesignTokens must expose brand colors');
      assert.equal(DesignTokens.brand.youtube, '#FF0000');
      assert.equal(DesignTokens.brand.whatsapp, '#25D366');
    });

    it('AgentActionCard contains zero hardcoded raw hex colors in action mapping', () => {
      const content = fs.readFileSync('src/presentation/components/AgentActionCard.tsx', 'utf8');
      assert.equal(
        content.includes("color: '#FF0000'"),
        false,
        'AgentActionCard must not contain raw #FF0000'
      );
      assert.equal(
        content.includes("color: '#25D366'"),
        false,
        'AgentActionCard must not contain raw #25D366'
      );
      assert.ok(
        content.includes('brandColors.youtube'),
        'AgentActionCard must use brandColors.youtube'
      );
      assert.ok(
        content.includes('brandColors.whatsapp'),
        'AgentActionCard must use brandColors.whatsapp'
      );
      assert.ok(
        content.includes('brandColors.telegram'),
        'AgentActionCard must use brandColors.telegram'
      );
      assert.ok(
        content.includes('brandColors.phone'),
        'AgentActionCard must use brandColors.phone'
      );
      assert.ok(content.includes('brandColors.sms'), 'AgentActionCard must use brandColors.sms');
    });

    it('VoiceActivationButton uses dynamic theme colors instead of static STATUS_COLORS hex map', () => {
      const content = fs.readFileSync(
        'src/features/voice/components/VoiceActivationButton.tsx',
        'utf8'
      );
      assert.equal(
        content.includes("LISTENING: '#22c55e'"),
        false,
        'VoiceActivationButton must not hardcode #22c55e'
      );
      assert.equal(
        content.includes("PROCESSING: '#f59e0b'"),
        false,
        'VoiceActivationButton must not hardcode #f59e0b'
      );
      assert.ok(
        content.includes('theme.accentSecondary'),
        'VoiceActivationButton must reference theme.accentSecondary'
      );
      assert.ok(
        content.includes('theme.accentWarning'),
        'VoiceActivationButton must reference theme.accentWarning'
      );
      assert.ok(
        content.includes('theme.accentDanger'),
        'VoiceActivationButton must reference theme.accentDanger'
      );
    });

    it('ChatMessage uses tokenized theme colors for message bubbles and code blocks', () => {
      const content = fs.readFileSync('src/presentation/components/ChatMessage.tsx', 'utf8');
      assert.equal(
        content.includes("backgroundColor: theme.isDark ? '#20232B' : '#EEF2FF'"),
        false,
        'ChatMessage must not hardcode #20232B or #EEF2FF'
      );
      assert.equal(
        content.includes("backgroundColor: theme.isDark ? '#11131B' : '#F0F2F7'"),
        false,
        'ChatMessage must not hardcode #11131B or #F0F2F7'
      );
      assert.ok(
        content.includes('theme.surfaceElevated'),
        'ChatMessage must use theme.surfaceElevated'
      );
      assert.ok(
        content.includes('theme.inputBg'),
        'ChatMessage must use theme.inputBg for code blocks'
      );
    });

    it('OnboardingScreen does not use hardcoded hexes in success cards or containers', () => {
      const content = fs.readFileSync('src/presentation/screens/OnboardingScreen.tsx', 'utf8');
      assert.equal(
        content.includes("backgroundColor: '#F5F6FA'"),
        false,
        'OnboardingScreen container must not hardcode #F5F6FA'
      );
      assert.equal(
        content.includes("backgroundColor: '#064E3B'"),
        false,
        'OnboardingScreen must not hardcode #064E3B'
      );
      assert.equal(
        content.includes("borderColor: '#059669'"),
        false,
        'OnboardingScreen must not hardcode #059669'
      );
    });

    it('ChatGPTInputBox dynamically derives input surface and border from theme', () => {
      const content = fs.readFileSync('src/shared/ui/Input/ChatGPTInputBox.tsx', 'utf8');
      assert.equal(
        content.includes("inputBgColor = theme.isDark ? '#212328' : '#F1F3F5'"),
        false,
        'ChatGPTInputBox must not hardcode #212328'
      );
      assert.ok(
        content.includes('inputBgColor = theme.inputBg'),
        'ChatGPTInputBox must resolve inputBgColor from theme.inputBg'
      );
      assert.ok(
        content.includes('theme.accentSecondary') && content.includes('theme.inputBorder'),
        'ChatGPTInputBox must resolve inputBorderColor dynamically'
      );
    });
  });

  describe('AUDIT-UI-002 & AUDIT-UI-003: Icons, Voice Orbs & State Feedback', () => {
    it('VoiceActivationButton uses vector icons (Mic, Hourglass, Volume2, AlertCircle) without emojis', () => {
      const content = fs.readFileSync(
        'src/features/voice/components/VoiceActivationButton.tsx',
        'utf8'
      );
      assert.ok(content.includes('<Mic'), 'VoiceActivationButton must render <Mic />');
      assert.ok(content.includes('<Hourglass'), 'VoiceActivationButton must render <Hourglass />');
      assert.ok(content.includes('<Volume2'), 'VoiceActivationButton must render <Volume2 />');
      assert.ok(
        content.includes('<AlertCircle'),
        'VoiceActivationButton must render <AlertCircle />'
      );
      assert.equal(content.includes("'🎤'"), false, 'Must not use mic emoji');
      assert.equal(content.includes("'⏳'"), false, 'Must not use hourglass emoji');
    });

    it('VoiceStatusBanner supports all conversational statuses with semantic tokens and alert live region', () => {
      const content = fs.readFileSync('src/presentation/components/VoiceStatusBanner.tsx', 'utf8');
      assert.ok(
        content.includes('accessibilityRole="alert"'),
        'VoiceStatusBanner must declare alert role'
      );
      assert.ok(
        content.includes('accessibilityLiveRegion="polite"'),
        'VoiceStatusBanner must declare polite live region'
      );
      assert.ok(content.includes('LISTENING'), 'Must support LISTENING status');
      assert.ok(content.includes('THINKING'), 'Must support THINKING status');
      assert.ok(content.includes('SPEAKING'), 'Must support SPEAKING status');
      assert.ok(content.includes('INTERRUPTED'), 'Must support INTERRUPTED status');
      assert.ok(content.includes('EXECUTING_TOOL'), 'Must support EXECUTING_TOOL status');
      assert.ok(content.includes('ERROR'), 'Must support ERROR status');
    });

    it('VoiceOrb cleanly delegates all conversational states to KVoiceOrb', () => {
      const content = fs.readFileSync('src/presentation/components/VoiceOrb.tsx', 'utf8');
      assert.ok(content.includes('<KVoiceOrb'), 'VoiceOrb must delegate to KVoiceOrb');
      assert.ok(content.includes('mapStatusToState'), 'VoiceOrb must map status to state');
    });

    it('keeps native-driven opacity and JS-driven layout props on separate Animated.View nodes', () => {
      const content = fs.readFileSync('src/features/voice/screens/HomeScreen.tsx', 'utf8');
      const animatedTags = content.match(/<Animated\.View[\s\S]*?>/g) ?? [];

      assert.ok(animatedTags.length > 0, 'HomeScreen must render Animated.View nodes');

      for (const tag of animatedTags) {
        const animatesOpacity = /\bopacity\s*:/.test(tag);
        const animatesLayout = /\b(height|width|top|left|margin\w*|padding\w*)\s*:/.test(tag);
        assert.equal(
          animatesOpacity && animatesLayout,
          false,
          `React Native promotes every value on one Animated.View to the native graph, so ` +
            `JS-driven layout props next to native-driven opacity throw at runtime: ${tag}`
        );
      }
    });
  });

  describe('AUDIT-UI-005 & AUDIT-UI-006: Accessibility & Touch Target Standards', () => {
    it('AgentActionCard provides physical confirmation with >=48dp touch target and accessibility attributes', () => {
      const content = fs.readFileSync('src/presentation/components/AgentActionCard.tsx', 'utf8');
      assert.ok(
        content.includes('accessibilityLabel="Cancel action"'),
        'AgentActionCard cancel button must have accessibility label'
      );
      assert.ok(
        content.includes('accessibilityLabel={`Confirm ${confirmLabel}`}'),
        'AgentActionCard confirm button must have accessibility label'
      );
      assert.ok(
        content.includes('minHeight: 48'),
        'AgentActionCard buttons must specify minHeight: 48 for Android touch target compliance'
      );
      assert.ok(
        content.includes('hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}'),
        'AgentActionCard buttons must include hitSlop'
      );
    });

    it('VoiceActivationButton wrapper is accessible={false} while TouchableOpacity owns button role', () => {
      const content = fs.readFileSync(
        'src/features/voice/components/VoiceActivationButton.tsx',
        'utf8'
      );
      assert.ok(
        content.includes('accessible={false}'),
        'Outer wrapper must not duplicate button accessibility role'
      );
      assert.ok(
        content.includes('accessibilityRole="button"'),
        'Inner TouchableOpacity must own button accessibility role'
      );
      assert.ok(
        content.includes('accessibilityLabel={STATUS_LABELS[status]}'),
        'Button must have dynamic accessibility label'
      );
    });

    it('ScreenHeader back button and action button both have accessibility roles and labels', () => {
      const content = fs.readFileSync('src/shared/ui/Layout/ScreenHeader.tsx', 'utf8');
      assert.ok(
        content.includes('accessibilityLabel="Go back"'),
        'ScreenHeader back button must have Go back label'
      );
      assert.ok(
        content.includes("accessibilityLabel={rightAction.label || 'Header action'}"),
        'ScreenHeader right action must have accessibility label'
      );
    });

    it('AppNavigator removes BottomTabBar, isolates inactive screens, and ChatTopNavBar has accessible History and New Chat actions', () => {
      const navigator = fs.readFileSync('src/presentation/navigation/AppNavigator.tsx', 'utf8');
      assert.equal(
        navigator.includes('<BottomTabBar'),
        false,
        'AppNavigator must not render BottomTabBar'
      );
      assert.ok(
        navigator.includes('pointerEvents={activeTab ==='),
        'AppNavigator must disable pointerEvents on inactive screens'
      );
      assert.ok(
        navigator.includes('accessibilityElementsHidden={activeTab !=='),
        'AppNavigator must hide inactive screens from accessibility'
      );

      const topBar = fs.readFileSync('src/features/chat/components/ChatTopNavBar.tsx', 'utf8');
      assert.ok(
        topBar.includes('accessibilityLabel="Open chat history"'),
        'History icon button must have accessibility label'
      );
      assert.ok(
        topBar.includes('accessibilityLabel="Start a new chat"'),
        'New chat icon button must have accessibility label'
      );

      assert.equal(
        topBar.includes('Kyvanta'),
        false,
        'ChatTopNavBar must not render centered Kyvanta button'
      );
      assert.equal(
        topBar.includes('AI Hub'),
        false,
        'ChatTopNavBar must not render AI Hub option'
      );

      const drawer = fs.readFileSync('src/presentation/components/ChatHistoryDrawer.tsx', 'utf8');
      assert.ok(
        drawer.includes('>History<') || drawer.includes('History'),
        'ChatHistoryDrawer must render History title'
      );
      assert.equal(
        drawer.includes('Clear all chat history'),
        false,
        'ChatHistoryDrawer must not render Clear all chat history button'
      );
      assert.ok(
        drawer.includes('accessibilityLabel="Search chat history"'),
        'ChatHistoryDrawer must expose accessible expandable Search button in header'
      );
      assert.ok(
        drawer.includes('accessibilityLabel="Open Settings"'),
        'ChatHistoryDrawer must expose accessible Settings button in header'
      );

      const inputBox = fs.readFileSync('src/shared/ui/Input/ChatGPTInputBox.tsx', 'utf8');
      assert.ok(
        inputBox.includes('accessibilityLabel="Open Voice Mode"'),
        'ChatGPTInputBox must expose accessible Voice Mode button'
      );
    });

    it('All presentation and feature touchables exceed minimum touch target requirements', () => {
      const files = [
        'src/presentation/components/ChatMessage.tsx',
        'src/presentation/components/VoiceStatusBanner.tsx',
        'src/features/chat/components/ChatInputToolbar.tsx',
        'src/presentation/screens/skills/views/CalculatorSkillView.tsx',
        'src/features/voice/screens/VoiceAssistantScreen.tsx',
        'src/shared/ui/Button/AppButton.tsx',
        'src/shared/ui/Feedback/UndoSnackbar.tsx',
      ];

      for (const f of files) {
        const content = fs.readFileSync(f, 'utf8');
        assert.ok(
          content.includes('hitSlop') || content.includes('minHeight: 48'),
          `${f} must declare hitSlop or minHeight >= 48 for WCAG 2.1 touch target compliance`
        );
      }
    });

    it('100% of all TouchableOpacity and Pressable controls in src possess accessibilityRole and accessibilityLabel', () => {
      function extractTags(content: string) {
        const results: Array<{ tagName: string; fullTag: string; line: number }> = [];
        const startRegex = /<(TouchableOpacity|Pressable)\b/g;
        let match: RegExpExecArray | null;
        while ((match = startRegex.exec(content)) !== null) {
          const tagName = match[1];
          const startIndex = match.index;
          let i = startIndex + match[0].length;
          let inBraces = 0;
          let inQuote = false;
          let quoteChar = '';
          let tagEnd = -1;

          while (i < content.length) {
            const c = content[i];
            if (inQuote) {
              if (c === quoteChar && content[i - 1] !== '\\') inQuote = false;
            } else if (c === '"' || c === "'" || c === '`') {
              inQuote = true;
              quoteChar = c;
            } else if (c === '{') {
              inBraces++;
            } else if (c === '}') {
              inBraces--;
            } else if (c === '>' && inBraces === 0) {
              tagEnd = i;
              break;
            }
            i++;
          }

          if (tagEnd !== -1) {
            const fullTag = content.substring(startIndex, tagEnd + 1);
            const line = content.substring(0, startIndex).split('\n').length;
            results.push({ tagName, fullTag, line });
          }
        }
        return results;
      }

      const missingRole: Array<{ file: string; line: number }> = [];
      const missingLabel: Array<{ file: string; line: number }> = [];
      let totalInspected = 0;

      function checkDir(dir: string) {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const e of entries) {
          const full = path.join(dir, e.name);
          if (e.isDirectory() && e.name !== 'node_modules') {
            checkDir(full);
          } else if (/\.(tsx|jsx)$/.test(e.name)) {
            const content = fs.readFileSync(full, 'utf8');
            const tags = extractTags(content);
            for (const t of tags) {
              totalInspected++;
              const isAccessibleFalse = /accessible=\{(false|0)\}/.test(t.fullTag);
              const hasRole = /accessibilityRole=/.test(t.fullTag);
              const hasLabel = /accessibilityLabel=/.test(t.fullTag);

              if (!isAccessibleFalse) {
                if (!hasRole) missingRole.push({ file: full, line: t.line });
                if (!hasLabel) missingLabel.push({ file: full, line: t.line });
              }
            }
          }
        }
      }

      checkDir('src');
      assert.ok(
        totalInspected >= 120,
        `Must inspect all repository touchables (found ${totalInspected})`
      );
      assert.deepEqual(
        missingRole,
        [],
        `All active touchables must declare accessibilityRole: ${JSON.stringify(missingRole)}`
      );
      assert.deepEqual(
        missingLabel,
        [],
        `All active touchables must declare accessibilityLabel: ${JSON.stringify(missingLabel)}`
      );
    });

    it('AgentActionCard actions container supports flexWrap to avoid font scaling truncation', () => {
      const content = fs.readFileSync('src/presentation/components/AgentActionCard.tsx', 'utf8');
      assert.ok(
        content.includes("flexWrap: 'wrap'"),
        'AgentActionCard must specify flexWrap to handle 200% accessibility font scaling without overflowing'
      );
    });

    it('AppButton enforces minimum 48dp touch target and references tokenized badge colors', () => {
      const content = fs.readFileSync('src/shared/ui/Button/AppButton.tsx', 'utf8');
      assert.ok(content.includes('minHeight: 48'), 'AppButton must enforce minHeight: 48');
      assert.ok(
        content.includes('DesignTokens.colors.badge.dangerBgLight'),
        'AppButton must use tokenized badge color'
      );
    });

    it('StatusBadge uses tokenized light badge colors from DesignTokens.colors.badge', () => {
      const content = fs.readFileSync('src/shared/ui/Feedback/StatusBadge.tsx', 'utf8');
      assert.ok(
        content.includes('DesignTokens.colors.badge.successBgLight'),
        'StatusBadge must use DesignTokens.colors.badge.successBgLight'
      );
      assert.ok(
        content.includes('DesignTokens.colors.badge.warningBgLight'),
        'StatusBadge must use DesignTokens.colors.badge.warningBgLight'
      );
      assert.ok(
        content.includes('DesignTokens.colors.badge.dangerBgLight'),
        'StatusBadge must use DesignTokens.colors.badge.dangerBgLight'
      );
      assert.ok(
        content.includes('DesignTokens.colors.badge.infoBgLight'),
        'StatusBadge must use DesignTokens.colors.badge.infoBgLight'
      );
    });

    it('Entire src/ codebase outside theme/ contains zero raw hex color literals', () => {
      function walkDir(dir: string): string[] {
        let results: string[] = [];
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const e of entries) {
          const full = path.join(dir, e.name);
          if (e.isDirectory() && e.name !== 'node_modules' && e.name !== '.git') {
            results = results.concat(walkDir(full));
          } else if (/\.(tsx|ts)$/.test(e.name)) {
            results.push(full);
          }
        }
        return results;
      }

      const files = walkDir('src');
      const hexRegex = /#[0-9a-fA-F]{3,8}\b/g;
      const violations: Array<{ file: string; line: number; text: string }> = [];

      for (const f of files) {
        if (
          f.includes('theme' + path.sep + 'colors.ts') ||
          f.includes('theme' + path.sep + 'tokens.ts')
        ) {
          continue;
        }
        const content = fs.readFileSync(f, 'utf8');
        const lines = content.split('\n');
        lines.forEach((line, idx) => {
          // Allow SVG URL fragment references like url(#badgeGrad)
          const matches = line.match(hexRegex);
          if (matches) {
            violations.push({ file: f, line: idx + 1, text: line.trim() });
          }
        });
      }

      assert.deepEqual(
        violations,
        [],
        `Found untokenized raw hex literals outside theme/: ${JSON.stringify(violations, null, 2)}`
      );
    });

    it('KVoiceOrb and SiriAudioWaveRibbon use DesignTokens.orb and DesignTokens.waveform', () => {
      const orbContent = fs.readFileSync('src/presentation/components/KVoiceOrb.tsx', 'utf8');
      assert.ok(
        orbContent.includes('DesignTokens.orb.palette.cyan'),
        'KVoiceOrb must reference DesignTokens.orb.palette.cyan'
      );
      assert.ok(
        orbContent.includes('DesignTokens.orb.palette.blueLight'),
        'KVoiceOrb must reference DesignTokens.orb.palette.blueLight'
      );

      const waveContent = fs.readFileSync(
        'src/presentation/components/SiriAudioWaveRibbon.tsx',
        'utf8'
      );
      assert.ok(
        waveContent.includes('DesignTokens.waveform.cyan'),
        'SiriAudioWaveRibbon must reference DesignTokens.waveform.cyan'
      );
      assert.ok(
        waveContent.includes('DesignTokens.waveform.pink'),
        'SiriAudioWaveRibbon must reference DesignTokens.waveform.pink'
      );
    });

    it('ChatHistoryDrawer and CustomOptionSelectModal enforce WCAG touch target and tokens', () => {
      const drawerContent = fs.readFileSync(
        'src/presentation/components/ChatHistoryDrawer.tsx',
        'utf8'
      );
      assert.ok(
        drawerContent.includes('minHeight: 48'),
        'ChatHistoryDrawer buttons must enforce minHeight: 48'
      );
      assert.ok(
        drawerContent.includes('DesignTokens.colors.white'),
        'ChatHistoryDrawer must use DesignTokens.colors.white'
      );

      const modalContent = fs.readFileSync(
        'src/presentation/components/CustomOptionSelectModal.tsx',
        'utf8'
      );
      assert.ok(
        modalContent.includes('DesignTokens.colors.white'),
        'CustomOptionSelectModal radioInner must use DesignTokens.colors.white'
      );
    });

    it('MemoryScreen switch uses theme tokens instead of raw #666 / #333', () => {
      const content = fs.readFileSync('src/presentation/screens/MemoryScreen.tsx', 'utf8');
      assert.equal(
        content.includes("thumbColor={memoryEnabled ? theme.accentPrimary : '#666'}"),
        false
      );
      assert.equal(content.includes("trackColor={{ false: '#333'"), false);
      assert.ok(
        content.includes('thumbColor={memoryEnabled ? theme.accentPrimary : theme.cardBorder}'),
        'MemoryScreen switch must use theme.cardBorder'
      );
    });

    it('Theme color palettes maintain WCAG 2.1 AA contrast compliance', () => {
      // Helper to compute luminance
      function getLuminance(hex: string): number {
        const rgb = hex
          .replace('#', '')
          .match(/.{2}/g)
          ?.map((c) => parseInt(c, 16) / 255) || [0, 0, 0];
        const [r, g, b] = rgb.map((c) =>
          c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
        );
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }

      function getContrastRatio(hex1: string, hex2: string): number {
        const lum1 = getLuminance(hex1);
        const lum2 = getLuminance(hex2);
        const brightest = Math.max(lum1, lum2);
        const darkest = Math.min(lum1, lum2);
        return (brightest + 0.05) / (darkest + 0.05);
      }

      // Check textPrimary on background for DarkTheme
      const darkContrast = getContrastRatio(DarkTheme.textPrimary, DarkTheme.background);
      assert.ok(
        darkContrast >= 4.5,
        `Dark theme contrast must be >= 4.5:1 (got ${darkContrast.toFixed(2)})`
      );

      // Check textPrimary on background for LightTheme
      const lightContrast = getContrastRatio(LightTheme.textPrimary, LightTheme.background);
      assert.ok(
        lightContrast >= 4.5,
        `Light theme contrast must be >= 4.5:1 (got ${lightContrast.toFixed(2)})`
      );
    });

    it('uses opaque elevated input/nav/card surfaces, removes Show more/less collapse, and provides haptic feedback across UI sections', () => {
      const hexColor = /^#[0-9A-Fa-f]{6}$/;
      for (const theme of [LightTheme, DarkTheme]) {
        assert.match(theme.surface, hexColor);
        assert.match(theme.surfaceElevated, hexColor);
        assert.match(theme.card, hexColor);
        assert.match(theme.glassBg, hexColor);
        assert.match(theme.glassBgSecondary, hexColor);
        assert.match(theme.glassBgElevated, hexColor);
        assert.match(theme.inputBg, hexColor);
        assert.match(theme.chipBg, hexColor);
        assert.match(theme.navBg, hexColor);
      }

      const filesWithHaptics = [
        'src/features/chat/components/ChatTopNavBar.tsx',
        'src/shared/ui/Input/ChatGPTInputBox.tsx',
        'src/presentation/components/ChatMessage.tsx',
        'src/features/chat/components/PromptSuggestions.tsx',
        'src/presentation/screens/settings/SettingsHeader.tsx',
        'src/shared/ui/Layout/ScreenHeader.tsx',
        'src/features/voice/screens/HomeScreen.tsx',
        'src/shared/ui/Button/AppButton.tsx',
        'src/shared/ui/Card/Card.tsx',
        'src/presentation/screens/settings/SettingsList.tsx',
        'src/presentation/screens/settings/components/SettingsButton.tsx',
        'src/presentation/screens/settings/components/SettingsSegmentedControl.tsx',
        'src/presentation/screens/settings/components/SettingsSwitch.tsx',
        'src/presentation/components/ChatHistoryDrawer.tsx',
        'src/presentation/screens/skills/components/SkillCardRow.tsx',
        'src/presentation/screens/skills/components/SkillDetailModal.tsx',
        'src/presentation/screens/skills/views/NotesSkillView.tsx',
        'src/presentation/screens/skills/views/RemindersSkillView.tsx',
        'src/presentation/screens/skills/views/MemorySkillView.tsx',
        'src/presentation/screens/skills/views/CalculatorSkillView.tsx',
        'src/presentation/screens/skills/views/TranslationSkillView.tsx',
      ];

      for (const filePath of filesWithHaptics) {
        const content = fs.readFileSync(filePath, 'utf8');
        assert.ok(content.includes('triggerHaptic'), `${filePath} must use triggerHaptic`);
      }

      const topBar = fs.readFileSync('src/features/chat/components/ChatTopNavBar.tsx', 'utf8');
      const chatMessage = fs.readFileSync('src/presentation/components/ChatMessage.tsx', 'utf8');
      assert.ok(
        topBar.includes('GlassSurface') && topBar.includes('useNativeBlur'),
        'ChatTopNavBar must use GlassSurface with native blur'
      );
      assert.equal(chatMessage.includes('Show less'), false);
      assert.equal(chatMessage.includes('Show more'), false);
    });

    it('ChatHistoryDrawer removes New Conversation and Explore Assistant Skills, and ChatInputToolbar provides + menu options', () => {
      const drawer = fs.readFileSync('src/presentation/components/ChatHistoryDrawer.tsx', 'utf8');
      assert.equal(
        drawer.includes('New Conversation'),
        false,
        'ChatHistoryDrawer must not render New Conversation button'
      );
      assert.equal(
        drawer.includes('Explore Assistant Skills'),
        false,
        'ChatHistoryDrawer must not render Explore Assistant Skills shortcut'
      );

      const toolbar = fs.readFileSync('src/features/chat/components/ChatInputToolbar.tsx', 'utf8');
      assert.ok(toolbar.includes('onChooseImage'), 'ChatInputToolbar must accept onChooseImage');
      assert.ok(toolbar.includes('onChooseFile'), 'ChatInputToolbar must accept onChooseFile');
      assert.ok(toolbar.includes('onExploreSkills'), 'ChatInputToolbar must accept onExploreSkills');
      assert.ok(toolbar.includes("label: 'Images'"), 'ChatInputToolbar + menu must include Images option');
      assert.ok(toolbar.includes("label: 'Files'"), 'ChatInputToolbar + menu must include Files option');
      assert.ok(toolbar.includes("label: 'Explore Tools'"), 'ChatInputToolbar + menu must include Explore Tools option');

      const attachmentsHook = fs.readFileSync('src/features/chat/hooks/useChatAttachments.ts', 'utf8');
      assert.ok(
        attachmentsHook.includes('ImagePicker.launchImageLibraryAsync') &&
          attachmentsHook.includes("mediaTypes: ['images']"),
        'useChatAttachments.chooseImage must open the native gallery via expo-image-picker'
      );
      assert.ok(
        attachmentsHook.includes("pickDocumentWithTypes(['*/*'])"),
        'useChatAttachments.chooseFile must open file picker with */*'
      );
    });

    it('All themes define translucent glassTint and specular tokens, and GlassSurface supports BlurTarget context', () => {
      const colorsSource = fs.readFileSync('src/shared/theme/colors.ts', 'utf8');
      for (const token of [
        'glassTint:',
        'glassTintSecondary:',
        'glassTintElevated:',
        'glassBorderStrong:',
        'glassHighlight:',
      ]) {
        assert.ok(colorsSource.includes(token), `colors.ts must define ${token}`);
      }

      const glassSurface = fs.readFileSync('src/shared/ui/Glass/GlassSurface.tsx', 'utf8');
      assert.ok(
        glassSurface.includes('useGlassBackdrop'),
        'GlassSurface must read BlurTargetView ref from GlassBackdropContext'
      );
      assert.ok(
        glassSurface.includes('theme.glassHighlight'),
        'GlassSurface must render top-edge specular rim using theme.glassHighlight'
      );
    });
  });
});
