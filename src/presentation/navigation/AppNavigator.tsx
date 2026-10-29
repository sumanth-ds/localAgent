import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HomeScreen } from '../screens/HomeScreen';
import { ChatScreen } from '../screens/ChatScreen';
import { MemoryScreen } from '../screens/MemoryScreen';
import { ModelManagerScreen } from '../screens/ModelManagerScreen';
import { PrivacyDashboardScreen } from '../screens/PrivacyDashboardScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { OnboardingScreen } from '../screens/OnboardingScreen';
import { useSettingsStore } from '../../state/useSettingsStore';
import { DesignTokens } from '../../constants/DesignTokens';

export const AppNavigator: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'home' | 'chat' | 'memory' | 'models' | 'privacy' | 'settings'>('home');
  const { isOnboarded } = useSettingsStore();

  if (!isOnboarded) {
    return <OnboardingScreen />;
  }

  const renderScreen = () => {
    switch (activeTab) {
      case 'home':
        return <HomeScreen />;
      case 'chat':
        return <ChatScreen />;
      case 'memory':
        return <MemoryScreen />;
      case 'models':
        return <ModelManagerScreen />;
      case 'privacy':
        return <PrivacyDashboardScreen />;
      case 'settings':
        return <SettingsScreen />;
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.screenContainer}>{renderScreen()}</View>

      <View style={styles.tabBar}>
        <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('home')}>
          <Text style={[styles.tabLabel, activeTab === 'home' && styles.tabActive]}>🎙️ Voice</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('chat')}>
          <Text style={[styles.tabLabel, activeTab === 'chat' && styles.tabActive]}>💬 Chat</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('memory')}>
          <Text style={[styles.tabLabel, activeTab === 'memory' && styles.tabActive]}>🧠 Memory</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('models')}>
          <Text style={[styles.tabLabel, activeTab === 'models' && styles.tabActive]}>📦 Models</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('privacy')}>
          <Text style={[styles.tabLabel, activeTab === 'privacy' && styles.tabActive]}>🛡️ Privacy</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('settings')}>
          <Text style={[styles.tabLabel, activeTab === 'settings' && styles.tabActive]}>⚙️ Config</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DesignTokens.colors.backgroundDark,
  },
  screenContainer: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    height: 56,
    backgroundColor: DesignTokens.colors.surfaceDark,
    borderTopColor: DesignTokens.colors.borderDark,
    borderTopWidth: 1,
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
  },
  tabLabel: {
    color: DesignTokens.colors.textSecondary,
    fontSize: 10,
    fontWeight: '600',
  },
  tabActive: {
    color: DesignTokens.colors.accentPrimary,
    fontWeight: '800',
  },
});
