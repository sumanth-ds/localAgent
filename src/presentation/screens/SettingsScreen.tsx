import React, { useState, useEffect } from 'react';
import { View, StyleSheet, BackHandler } from 'react-native';
import { SettingsLandingScreen, type SettingsCategoryKey } from './settings/SettingsLandingScreen';
import { GeneralSettingsScreen } from './settings/GeneralSettingsScreen';
import { LLMModelSettingsScreen } from './settings/LLMModelSettingsScreen';
import { ModelHealthScreen } from './settings/ModelHealthScreen';
import { PerformanceSettingsScreen } from './settings/PerformanceSettingsScreen';
import { AppearanceSettingsScreen } from './settings/AppearanceSettingsScreen';
import { PrivacySecuritySettingsScreen } from './settings/PrivacySecuritySettingsScreen';
import { AppPermissionsSettingsScreen } from './settings/AppPermissionsSettingsScreen';
import { StorageSettingsScreen } from './settings/StorageSettingsScreen';
import { AboutSettingsScreen } from './settings/AboutSettingsScreen';
import { MemorySettingsScreen } from './settings/MemorySettingsScreen';
import { SkillsHubScreen } from './skills/SkillsHubScreen';
import { useTheme } from '../../constants/DesignTokens';

interface SettingsScreenProps {
  initialCategory?: SettingsCategoryKey | null;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ initialCategory = null }) => {
  const [activeCategory, setActiveCategory] = useState<SettingsCategoryKey | null>(initialCategory);
  const theme = useTheme();

  const handleBack = () => {
    setActiveCategory(null);
  };

  useEffect(() => {
    if (!activeCategory) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setActiveCategory(null);
      return true;
    });
    return () => sub.remove();
  }, [activeCategory]);

  const renderActiveScreen = () => {
    switch (activeCategory) {
      case 'general':
        return <GeneralSettingsScreen onBack={handleBack} />;
      case 'llm-model':
        return <LLMModelSettingsScreen onBack={handleBack} />;
      case 'skills-hub':
        return <SkillsHubScreen onBack={handleBack} />;
      case 'model-health':
        return <ModelHealthScreen onBack={handleBack} />;
      case 'performance':
        return <PerformanceSettingsScreen onBack={handleBack} />;
      case 'appearance':
        return <AppearanceSettingsScreen onBack={handleBack} />;
      case 'privacy-security':
        return <PrivacySecuritySettingsScreen onBack={handleBack} />;
      case 'app-permissions':
        return <AppPermissionsSettingsScreen onBack={handleBack} />;
      case 'storage':
        return <StorageSettingsScreen onBack={handleBack} />;
      case 'about':
        return <AboutSettingsScreen onBack={handleBack} />;
      case 'memory':
        return <MemorySettingsScreen onBack={handleBack} />;
      default:
        return <SettingsLandingScreen onSelectCategory={setActiveCategory} />;
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {renderActiveScreen()}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
