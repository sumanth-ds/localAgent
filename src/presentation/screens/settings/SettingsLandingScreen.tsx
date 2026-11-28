import React from 'react';
import {
  View,
  Text,
  StyleSheet,
} from 'react-native';
import { useTheme, DesignTokens, SettingsTypography } from '../../../shared/theme';
import { type IconName } from '../../components/AppIcon';
import { KVoiceOrb } from '../../components/KVoiceOrb';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { SettingsRow, SettingsSection } from './SettingsList';
import { SettingsStatusBadge } from './components';
import { diagnosticsEnabled } from '../../../config/featureFlags';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';

export type SettingsCategoryKey =
  | 'general'
  | 'speech-settings'
  | 'speech-models'
  | 'llm-model'
  | 'hardware-services'
  | 'backend-download'
  | 'model-health'
  | 'skills-hub'
  | 'performance'
  | 'appearance'
  | 'privacy-security'
  | 'app-lock'
  | 'app-permissions'
  | 'storage'
  | 'about'
  | 'app-update'
  | 'memory'
  | 'audit-log'
  | 'debug-tools'
  | 'network-activity-history';

interface SettingsLandingScreenProps {
  onSelectCategory: (category: SettingsCategoryKey) => void;
  onBack?: () => void;
}

interface SettingCardItem {
  key: SettingsCategoryKey;
  icon: IconName;
  title: string;
  description: string;
  badge?: 'healthy' | string;
}

interface SettingsGroup {
  id: string;
  title: string;
  items: SettingCardItem[];
}

export const SettingsLandingScreen: React.FC<SettingsLandingScreenProps> = ({
  onSelectCategory,
  onBack,
}) => {
  const theme = useTheme();
  const modelStatus = useLLMHealthStore((s) => s.modelStatus);
  const isHealthy = modelStatus === 'Ready' || modelStatus === 'Unavailable';

  const settingGroups: SettingsGroup[] = [
    {
      id: 'ai-group',
      title: 'AI & Speech Engines',
      items: [
        {
          key: 'llm-model',
          icon: 'cpu',
          title: 'AI Models & Inference',
          description: 'On-device LLM models, parameters & hardware modes',
          badge: isHealthy ? 'healthy' : undefined,
        },
        {
          key: 'speech-settings',
          icon: 'mic',
          title: 'Speech & Voice Engine',
          description: 'Sherpa-ONNX offline ASR, language & voice replies',
        },
        {
          key: 'general',
          icon: 'apps',
          title: 'Voice & Floating Agent',
          description: 'Global floating icon, overlay, mic & accessibility permissions',
        },
        {
          key: 'skills-hub',
          icon: 'apps',
          title: 'Skills Hub',
          description: '14 offline skills, device automation & tools',
        },
      ],
    },
    {
      id: 'hardware-group',
      title: 'Hardware & System Telemetry',
      items: [
        {
          key: 'hardware-services',
          icon: 'zap',
          title: 'Hardware & Active Services',
          description: 'SoC, GPU/NPU delegates, RAM & live service mapping',
        },
        {
          key: 'storage',
          icon: 'hard-drive',
          title: 'Storage & Memory',
          description: 'Model weights, private vault & device disk space',
        },
      ],
    },
    {
      id: 'privacy-group',
      title: 'Privacy & Security',
      items: [
        {
          key: 'privacy-security',
          icon: 'shield',
          title: 'Privacy & Data Vault',
          description: 'Network air-gap, memory controls & data shredder',
        },
        {
          key: 'audit-log',
          icon: 'activity',
          title: 'Activity & Audit Log',
          description: 'Local event timeline, privacy checks & export',
        },
        {
          key: 'app-lock',
          icon: 'shield',
          title: 'Biometric App Lock',
          description: 'Fingerprint lock & Android Keystore gating',
        },
        {
          key: 'app-permissions',
          icon: 'settings',
          title: 'App Permissions',
          description: 'WhatsApp, Phone, SMS & device automation policies',
        },
      ],
    },
    {
      id: 'system-group',
      title: 'Preferences & Device',
      items: [
        {
          key: 'appearance',
          icon: 'palette',
          title: 'Appearance',
          description: 'Color themes, dark mode & layout contrast',
        },
        {
          key: 'about',
          icon: 'info',
          title: 'About Device & App',
          description: 'Version, hardware specs & offline verification',
        },
        {
          key: 'app-update',
          icon: 'download',
          title: 'App Updates',
          description: 'Download the latest signed release APK',
        },
      ],
    },
  ];

  if (diagnosticsEnabled) {
    settingGroups.push({
      id: 'debug-group',
      title: 'Developer Diagnostics',
      items: [
        {
          key: 'debug-tools',
          icon: 'activity',
          title: 'Tool Diagnostics',
          description: 'Registry health, execution errors, and attachment state',
        },
      ],
    });
  }

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <SettingsHeader title="Settings" onBack={onBack} />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Section: Blended Orb + Title (matches reference image style) */}
        <View style={styles.heroSection}>
          <View style={styles.orbContainer}>
            {/* isStatic=false so orbital ring, aura glow, and waveform bars are visible */}
            <KVoiceOrb size={96} isStatic={false} state="idle" />
          </View>

          <Text style={[styles.heroTitle, { color: theme.textPrimary }]}>
            Voice Assistant
          </Text>

          <Text style={[styles.heroSubtitle, { color: theme.textSecondary }]}>
            100% Private, On-Device AI & System Controls
          </Text>
        </View>

        {/* Sub-Grouped Settings List */}
        {settingGroups.map((group) => (
          <SettingsSection key={group.id} title={group.title}>
            {group.items.map((item, index) => (
              <SettingsRow
                key={item.key}
                icon={item.icon}
                title={item.title}
                onPress={() => onSelectCategory(item.key)}
                right={
                  item.badge === 'healthy' ? (
                    <SettingsStatusBadge label="Healthy" tone="secondary" showDot />
                  ) : undefined
                }
                last={index === group.items.length - 1}
              />
            ))}
          </SettingsSection>
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    paddingHorizontal: DesignTokens.spacing.md,
    paddingTop: DesignTokens.spacing.xs,
    paddingBottom: 110,
  },
  heroSection: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: DesignTokens.spacing.sm,
    paddingBottom: DesignTokens.spacing.lg,
  },
  orbContainer: {
    marginVertical: DesignTokens.spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 140,
    minHeight: 136,
  },
  heroTitle: {
    ...SettingsTypography.screenTitle,
    textAlign: 'center',
    marginTop: DesignTokens.spacing.md,
    marginBottom: DesignTokens.spacing.xs,
  },
  heroSubtitle: {
    ...SettingsTypography.rowSubtitle,
    textAlign: 'center',
    paddingHorizontal: DesignTokens.spacing.lg,
    maxWidth: 320,
  },
});
