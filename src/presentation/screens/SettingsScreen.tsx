import React, { useState, useEffect } from 'react';
import { View, StyleSheet, BackHandler } from 'react-native';
import { AnimatedStackView } from '../../shared/ui';
import { triggerHaptic } from '../../shared/utils/haptics';
import { SettingsLandingScreen, type SettingsCategoryKey } from './settings/SettingsLandingScreen';
import { GeneralSettingsScreen } from './settings/GeneralSettingsScreen';
import { LLMModelSettingsScreen } from './settings/LLMModelSettingsScreen';
import { ModelHealthScreen } from './settings/ModelHealthScreen';
import { PerformanceSettingsScreen } from './settings/PerformanceSettingsScreen';
import { AppearanceSettingsScreen } from './settings/AppearanceSettingsScreen';
import { PrivacySecuritySettingsScreen } from './settings/PrivacySecuritySettingsScreen';
import { AppLockSettingsScreen } from './settings/AppLockSettingsScreen';
import { AppPermissionsSettingsScreen } from './settings/AppPermissionsSettingsScreen';
import { StorageSettingsScreen } from './settings/StorageSettingsScreen';
import { AboutSettingsScreen } from './settings/AboutSettingsScreen';
import { AppUpdateScreen } from './settings/AppUpdateScreen';
import { MemorySettingsScreen } from './settings/MemorySettingsScreen';
import { AuditLogSettingsScreen } from './settings/AuditLogSettingsScreen';
import { ToolDiagnosticsScreen } from './settings/ToolDiagnosticsScreen';
import { BackendDownloadScreen } from './settings/BackendDownloadScreen';
import { HardwareServicesScreen } from './settings/HardwareServicesScreen';
import { NetworkActivityHistoryScreen } from './settings/NetworkActivityHistoryScreen';
import { SkillsHubScreen } from './skills/SkillsHubScreen';
import { SpeechSettingsScreen } from '../../features/voice/screens/SpeechSettingsScreen';
import { ModelManagerScreen } from '../../features/voice/screens/ModelManagerScreen';
import { useTheme } from '../../shared/theme';
import { diagnosticsEnabled } from '../../config/featureFlags';

interface SettingsScreenProps {
  initialCategory?: SettingsCategoryKey | null;
  onBackToChat?: () => void;
  onExecutePrompt?: (prompt: string) => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  initialCategory = null,
  onBackToChat,
  onExecutePrompt,
}) => {
  const [categoryStack, setCategoryStack] = useState<SettingsCategoryKey[]>(
    initialCategory ? [initialCategory] : []
  );
  const [navDirection, setNavDirection] = useState<'forward' | 'back'>('forward');
  const theme = useTheme();

  const activeCategory = categoryStack.length > 0 ? categoryStack[categoryStack.length - 1] : null;

  const pushCategory = (category: SettingsCategoryKey) => {
    triggerHaptic('selection');
    setNavDirection('forward');
    setCategoryStack((prev) => [...prev, category]);
  };

  const handleBack = () => {
    triggerHaptic('light');
    setNavDirection('back');
    setCategoryStack((prev) => (prev.length > 0 ? prev.slice(0, prev.length - 1) : []));
  };

  useEffect(() => {
    if (categoryStack.length === 0) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleBack();
      return true;
    });
    return () => sub.remove();
  }, [categoryStack]);

  const renderActiveScreen = () => {
    switch (activeCategory) {
      case 'general':
        return (
          <GeneralSettingsScreen
            onBack={handleBack}
            onOpenSpeechSettings={() => pushCategory('speech-settings')}
          />
        );
      case 'speech-settings':
        return (
          <SpeechSettingsScreen
            onBack={handleBack}
            onOpenModelManager={() => pushCategory('speech-models')}
          />
        );
      case 'speech-models':
        return <ModelManagerScreen onBack={handleBack} />;
      case 'llm-model':
        return <LLMModelSettingsScreen onBack={handleBack} />;
      case 'hardware-services':
        return (
          <HardwareServicesScreen
            onBack={handleBack}
            onOpenModelSettings={() => pushCategory('llm-model')}
            onOpenSpeechSettings={() => pushCategory('speech-settings')}
          />
        );
      case 'backend-download':
        return <BackendDownloadScreen onBack={handleBack} />;
      case 'skills-hub':
        return <SkillsHubScreen onBack={handleBack} onExecutePrompt={onExecutePrompt} />;
      case 'model-health':
        return <ModelHealthScreen onBack={handleBack} />;
      case 'performance':
        return (
          <PerformanceSettingsScreen
            onBack={handleBack}
            onOpenHardwareBackends={() => pushCategory('backend-download')}
          />
        );
      case 'appearance':
        return <AppearanceSettingsScreen onBack={handleBack} />;
      case 'privacy-security':
        return (
          <PrivacySecuritySettingsScreen
            onBack={handleBack}
            onOpenAppLock={() => pushCategory('app-lock')}
            onOpenActionPermissions={() => pushCategory('app-permissions')}
            onOpenMemory={() => pushCategory('memory')}
            onOpenAuditLog={() => pushCategory('audit-log')}
            onOpenNetworkActivity={() => pushCategory('network-activity-history')}
          />
        );
      case 'network-activity-history':
        return <NetworkActivityHistoryScreen onBack={handleBack} />;
      case 'app-lock':
        return <AppLockSettingsScreen onBack={handleBack} />;
      case 'audit-log':
        return <AuditLogSettingsScreen onBack={handleBack} />;
      case 'debug-tools':
        return diagnosticsEnabled ? <ToolDiagnosticsScreen onBack={handleBack} /> : <SettingsLandingScreen onSelectCategory={pushCategory} />;
      case 'app-permissions':
        return <AppPermissionsSettingsScreen onBack={handleBack} />;
      case 'storage':
        return (
          <StorageSettingsScreen
            onBack={handleBack}
            onOpenMemory={() => pushCategory('memory')}
          />
        );
      case 'about':
        return (
          <AboutSettingsScreen
            onBack={handleBack}
            onOpenAppUpdate={() => pushCategory('app-update')}
          />
        );
      case 'app-update':
        return <AppUpdateScreen onBack={handleBack} />;
      case 'memory':
        return <MemorySettingsScreen onBack={handleBack} />;
      default:
        return <SettingsLandingScreen onSelectCategory={pushCategory} onBack={onBackToChat} />;
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AnimatedStackView
        transitionKey={activeCategory ?? 'landing'}
        direction={navDirection}
      >
        {renderActiveScreen()}
      </AnimatedStackView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
