# -*- coding: utf-8 -*-
import os

BASE_DIR = r"E:\Freelancer\personalAssistance"

def write_file(rel_path, content):
    full_path = os.path.join(BASE_DIR, rel_path)
    os.makedirs(os.path.dirname(full_path), exist_ok=True)
    with open(full_path, "w", encoding="utf-8") as f:
        f.write(content.strip() + "\n")
    print(f"Created: {rel_path} ({len(content)} bytes)")

# ==============================================================================
# COMPONENTS
# ==============================================================================

write_file("src/presentation/components/VoiceOrb.tsx", """import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Animated, Text } from 'react-native';
import { DesignTokens } from '../../constants/DesignTokens';
import type { ConversationStatus } from '../../types/voice';

interface VoiceOrbProps {
  status: ConversationStatus;
  rmsLevel: number;
}

export const VoiceOrb: React.FC<VoiceOrbProps> = ({ status, rmsLevel }) => {
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (status === 'LISTENING') {
      Animated.spring(pulseAnim, {
        toValue: 1 + rmsLevel * 0.8,
        useNativeDriver: true,
      }).start();
    } else if (status === 'THINKING') {
      Animated.loop(
        Animated.timing(rotateAnim, {
          toValue: 1,
          duration: 1500,
          useNativeDriver: true,
        })
      ).start();
    } else if (status === 'SPEAKING') {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.25, duration: 400, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 0.95, duration: 400, useNativeDriver: true }),
        ])
      ).start();
    } else {
      pulseAnim.setValue(1);
      rotateAnim.setValue(0);
    }
  }, [status, rmsLevel]);

  const getStatusColor = () => {
    switch (status) {
      case 'LISTENING':
        return '#06B6D4'; // Cyan
      case 'THINKING':
        return '#8B5CF6'; // Purple
      case 'EXECUTING_TOOL':
        return DesignTokens.colors.accentWarning; // Amber
      case 'SPEAKING':
        return DesignTokens.colors.accentSecondary; // Emerald Green
      case 'ERROR':
        return DesignTokens.colors.accentDanger;
      default:
        return DesignTokens.colors.accentPrimary;
    }
  };

  const spin = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View style={styles.container}>
      <Animated.View
        style={[
          styles.outerRing,
          {
            borderColor: getStatusColor(),
            transform: [{ scale: pulseAnim }, { rotate: status === 'THINKING' ? spin : '0deg' }],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.innerOrb,
          {
            backgroundColor: getStatusColor(),
            transform: [{ scale: pulseAnim }],
          },
        ]}
      >
        <Text style={styles.statusLabel}>{status}</Text>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: 220,
    height: 220,
    justifyContent: 'center',
    alignItems: 'center',
  },
  outerRing: {
    position: 'absolute',
    width: 200,
    height: 200,
    borderRadius: 100,
    borderWidth: 2,
    borderStyle: 'dashed',
    opacity: 0.7,
  },
  innerOrb: {
    width: 140,
    height: 140,
    borderRadius: 70,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 10,
    shadowColor: '#6366F1',
    shadowOpacity: 0.5,
    shadowRadius: 20,
  },
  statusLabel: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
});
""")

write_file("src/presentation/components/SimulationModeBanner.tsx", """import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { isExpoGo } from '../../engine/ai/RuntimeFactory';
import { DesignTokens } from '../../constants/DesignTokens';

export const SimulationModeBanner: React.FC = () => {
  if (!isExpoGo) return null;

  return (
    <View style={styles.banner}>
      <Text style={styles.badge}>EXPO GO v58.0.5</Text>
      <Text style={styles.text}>
        Simulation Mode Active. Build with <Text style={styles.bold}>npx expo run:android</Text> for C++ NDK inference.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    backgroundColor: '#1E1B4B',
    borderColor: '#4338CA',
    borderWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginHorizontal: 16,
    marginTop: 8,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  badge: {
    backgroundColor: '#6366F1',
    color: '#FFF',
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  text: {
    color: '#C7D2FE',
    fontSize: 11,
    flex: 1,
  },
  bold: {
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
""")

write_file("src/presentation/components/ToolExecutionCard.tsx", """import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { DesignTokens } from '../../constants/DesignTokens';
import type { ToolInvocationRecord } from '../../types/tools';

interface Props {
  record: ToolInvocationRecord;
}

export const ToolExecutionCard: React.FC<Props> = ({ record }) => {
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.toolName}>🛠️ {record.toolName}</Text>
        <Text style={styles.tierBadge}>Tier {record.securityTier}</Text>
      </View>
      <Text style={styles.params}>{JSON.stringify(record.parameters)}</Text>
      {record.result && (
        <Text style={styles.result}>Result: {JSON.stringify(record.result)}</Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: DesignTokens.colors.surfaceElevated,
    borderRadius: 8,
    padding: 10,
    marginTop: 8,
    borderLeftWidth: 3,
    borderLeftColor: DesignTokens.colors.accentWarning,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  toolName: {
    color: DesignTokens.colors.textPrimary,
    fontWeight: '700',
    fontSize: 13,
  },
  tierBadge: {
    color: DesignTokens.colors.accentWarning,
    fontSize: 11,
    fontWeight: '600',
  },
  params: {
    color: DesignTokens.colors.textSecondary,
    fontSize: 12,
    fontFamily: 'monospace',
  },
  result: {
    color: DesignTokens.colors.accentSecondary,
    fontSize: 12,
    marginTop: 4,
    fontWeight: '500',
  },
});
""")

# ==============================================================================
# SCREENS
# ==============================================================================

write_file("src/presentation/screens/HomeScreen.tsx", """import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { VoiceOrb } from '../components/VoiceOrb';
import { SimulationModeBanner } from '../components/SimulationModeBanner';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { useAudioVisualizerStore } from '../../state/useAudioVisualizerStore';
import { AIOrchestrator } from '../../engine/orchestrator/AIOrchestrator';
import { DesignTokens } from '../../constants/DesignTokens';

const orchestrator = new AIOrchestrator();

export const HomeScreen: React.FC = () => {
  const { status, streamingResponse, activeToolName } = useVoiceSessionStore();
  const { rmsLevel } = useAudioVisualizerStore();

  const handleSimulateCommand = (cmd: string) => {
    orchestrator.processUtterance(cmd);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <SimulationModeBanner />

      <View style={styles.header}>
        <Text style={styles.appTitle}>Private Voice Agent</Text>
        <Text style={styles.privacyBadge}>🟢 OFFLINE | 0 B EGRESS</Text>
      </View>

      <View style={styles.orbWrapper}>
        <VoiceOrb status={status} rmsLevel={rmsLevel} />
      </View>

      <View style={styles.responseContainer}>
        <Text style={styles.responseLabel}>
          {activeToolName ? `Executing ${activeToolName}...` : status}
        </Text>
        <Text style={styles.responseText}>
          {streamingResponse || 'Say "Hey Agent" or tap a sample query below.'}
        </Text>
      </View>

      <View style={styles.quickCommands}>
        <Text style={styles.quickLabel}>Sample Offline Voice Commands:</Text>
        <TouchableOpacity
          style={styles.chip}
          onPress={() => handleSimulateCommand('Set an alarm for 7:30 AM')}
        >
          <Text style={styles.chipText}>⏰ Set an alarm for 7:30 AM</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.chip}
          onPress={() => handleSimulateCommand('Remember that my gate code is 4821')}
        >
          <Text style={styles.chipText}>🧠 Remember that my gate code is 4821</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.chip}
          onPress={() => handleSimulateCommand('What is my gate code?')}
        >
          <Text style={styles.chipText}>🔍 What is my gate code?</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.chip}
          onPress={() => handleSimulateCommand('Check device battery status')}
        >
          <Text style={styles.chipText}>🔋 Check device battery status</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.chip}
          onPress={() => handleSimulateCommand('Turn on the flashlight')}
        >
          <Text style={styles.chipText}>🔦 Turn on the flashlight</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DesignTokens.colors.backgroundDark,
  },
  content: {
    paddingBottom: 40,
  },
  header: {
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 8,
  },
  appTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: DesignTokens.colors.textPrimary,
  },
  privacyBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: DesignTokens.colors.accentSecondary,
    marginTop: 4,
    letterSpacing: 1,
  },
  orbWrapper: {
    alignItems: 'center',
    marginVertical: 24,
  },
  responseContainer: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    marginHorizontal: 16,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: DesignTokens.colors.borderDark,
    minHeight: 90,
  },
  responseLabel: {
    color: DesignTokens.colors.accentPrimary,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  responseText: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 15,
    lineHeight: 22,
  },
  quickCommands: {
    marginTop: 24,
    marginHorizontal: 16,
  },
  quickLabel: {
    color: DesignTokens.colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 10,
  },
  chip: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 20,
    marginBottom: 8,
  },
  chipText: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 13,
  },
});
""")

write_file("src/presentation/screens/MemoryScreen.tsx", """import React, { useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, TextInput } from 'react-native';
import { useMemoryStore } from '../../state/useMemoryStore';
import { DesignTokens } from '../../constants/DesignTokens';
import type { MemoryRecord } from '../../types/memory';

export const MemoryScreen: React.FC = () => {
  const { memories, deleteMemory, addMemory } = useMemoryStore();
  const [search, setSearch] = useState('');
  const [newFact, setNewFact] = useState('');

  const filtered = memories.filter(
    (m) => m.factText.toLowerCase().includes(search.toLowerCase()) || m.category.includes(search.toLowerCase())
  );

  const handleAddFact = () => {
    if (newFact.trim()) {
      addMemory(newFact.trim());
      setNewFact('');
    }
  };

  const renderItem = ({ item }: { item: MemoryRecord }) => (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.categoryBadge}>{item.category.replace('_', ' ')}</Text>
        <TouchableOpacity onPress={() => deleteMemory(item.id)}>
          <Text style={styles.deleteBtn}>✕ Delete</Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.factText}>{item.factText}</Text>
      <Text style={styles.meta}>Accessed {item.accessCount} times • Confidence {Math.round(item.confidence * 100)}%</Text>
    </View>
  );

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Private Memory Vault</Text>
      <Text style={styles.subtitle}>Retained locally in encrypted SQLite. Never uploaded.</Text>

      <TextInput
        style={styles.searchBar}
        placeholder="Search stored memories..."
        placeholderTextColor={DesignTokens.colors.textMuted}
        value={search}
        onChangeText={setSearch}
      />

      <View style={styles.addSection}>
        <TextInput
          style={styles.input}
          placeholder="Add a new fact to remember..."
          placeholderTextColor={DesignTokens.colors.textMuted}
          value={newFact}
          onChangeText={setNewFact}
        />
        <TouchableOpacity style={styles.addBtn} onPress={handleAddFact}>
          <Text style={styles.addBtnText}>Save</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DesignTokens.colors.backgroundDark,
    padding: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: DesignTokens.colors.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: DesignTokens.colors.textSecondary,
    marginBottom: 16,
  },
  searchBar: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    color: DesignTokens.colors.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    marginBottom: 12,
  },
  addSection: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  input: {
    flex: 1,
    backgroundColor: DesignTokens.colors.surfaceDark,
    color: DesignTokens.colors.textPrimary,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: DesignTokens.colors.borderDark,
  },
  addBtn: {
    backgroundColor: DesignTokens.colors.accentPrimary,
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderRadius: 8,
  },
  addBtnText: {
    color: '#FFF',
    fontWeight: '700',
  },
  list: {
    paddingBottom: 24,
  },
  card: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  categoryBadge: {
    color: DesignTokens.colors.accentPrimary,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  deleteBtn: {
    color: DesignTokens.colors.accentDanger,
    fontSize: 11,
    fontWeight: '700',
  },
  factText: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 6,
  },
  meta: {
    color: DesignTokens.colors.textMuted,
    fontSize: 11,
  },
});
""")

write_file("src/presentation/screens/ModelManagerScreen.tsx", """import React from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity } from 'react-native';
import { useModelStore } from '../../state/useModelStore';
import { DesignTokens } from '../../constants/DesignTokens';
import type { ModelInfo } from '../../constants/ModelCatalog';

export const ModelManagerScreen: React.FC = () => {
  const { models, activeModelId, setActiveModel } = useModelStore();

  const renderItem = ({ item }: { item: ModelInfo }) => {
    const isActive = item.id === activeModelId;

    return (
      <View style={[styles.card, isActive && styles.cardActive]}>
        <View style={styles.cardHeader}>
          <Text style={styles.modelName}>{item.name}</Text>
          <Text style={[styles.badge, isActive ? styles.badgeActive : styles.badgeInactive]}>
            {isActive ? 'ACTIVE' : 'READY'}
          </Text>
        </View>
        <Text style={styles.description}>{item.description}</Text>
        <View style={styles.metaRow}>
          <Text style={styles.meta}>Params: {item.parameterCount}</Text>
          <Text style={styles.meta}>Size: {item.formattedSize}</Text>
          <Text style={styles.meta}>RAM: {item.minRamRequirementMb} MB</Text>
        </View>
        {!isActive && (
          <TouchableOpacity style={styles.switchBtn} onPress={() => setActiveModel(item.id)}>
            <Text style={styles.switchBtnText}>Select Model</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Model Manager</Text>
      <Text style={styles.subtitle}>On-device quantized GGUF weights. Run with C++ llama.cpp.</Text>

      <FlatList
        data={models}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DesignTokens.colors.backgroundDark,
    padding: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: DesignTokens.colors.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: DesignTokens.colors.textSecondary,
    marginBottom: 16,
  },
  list: {
    paddingBottom: 24,
  },
  card: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    marginBottom: 12,
  },
  cardActive: {
    borderColor: DesignTokens.colors.accentPrimary,
    borderWidth: 1.5,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  modelName: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  badge: {
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  badgeActive: {
    backgroundColor: DesignTokens.colors.accentPrimary,
    color: '#FFF',
  },
  badgeInactive: {
    backgroundColor: DesignTokens.colors.surfaceElevated,
    color: DesignTokens.colors.textMuted,
  },
  description: {
    color: DesignTokens.colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 10,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopColor: DesignTokens.colors.borderDark,
    borderTopWidth: 1,
    paddingTop: 8,
  },
  meta: {
    color: DesignTokens.colors.textMuted,
    fontSize: 11,
  },
  switchBtn: {
    marginTop: 10,
    backgroundColor: DesignTokens.colors.surfaceElevated,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    paddingVertical: 8,
    borderRadius: 6,
    alignItems: 'center',
  },
  switchBtnText: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
});
""")

write_file("src/presentation/screens/PrivacyDashboardScreen.tsx", """import React from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Alert } from 'react-native';
import { usePrivacyAuditStore } from '../../state/usePrivacyAuditStore';
import { useMemoryStore } from '../../state/useMemoryStore';
import { DesignTokens } from '../../constants/DesignTokens';

export const PrivacyDashboardScreen: React.FC = () => {
  const { totalBytesEgress, auditEvents, clearLogs } = usePrivacyAuditStore();
  const { clearAll } = useMemoryStore();

  const handlePurgeAll = () => {
    Alert.alert(
      'Emergency Data Shredding',
      'This will cryptographically erase all local conversations, memories, and audit logs. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Erase All Data',
          style: 'destructive',
          onPress: () => {
            clearAll();
            clearLogs();
            Alert.alert('Data Shredded', 'All records have been permanently wiped from internal storage.');
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Privacy Dashboard</Text>
      <Text style={styles.subtitle}>Verifiable Zero-Egress On-Device Security Monitor</Text>

      <View style={styles.meterCard}>
        <Text style={styles.meterLabel}>TOTAL CLOUD EGRESS</Text>
        <Text style={styles.meterValue}>{totalBytesEgress} Bytes</Text>
        <Text style={styles.meterSubtext}>100% of reasoning, voice & memories remain on device</Text>
      </View>

      <TouchableOpacity style={styles.purgeBtn} onPress={handlePurgeAll}>
        <Text style={styles.purgeBtnText}>🚨 Shred All Memories & Local Data</Text>
      </TouchableOpacity>

      <Text style={styles.logTitle}>Device Audit Trail</Text>
      <FlatList
        data={auditEvents}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.logItem}>
            <Text style={styles.logType}>{item.type}</Text>
            <Text style={styles.logDesc}>{item.description}</Text>
            <Text style={styles.logTime}>{new Date(item.timestamp).toLocaleTimeString()}</Text>
          </View>
        )}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DesignTokens.colors.backgroundDark,
    padding: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: DesignTokens.colors.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: DesignTokens.colors.textSecondary,
    marginBottom: 16,
  },
  meterCard: {
    backgroundColor: '#064E3B',
    borderColor: '#059669',
    borderWidth: 1,
    borderRadius: 12,
    padding: 18,
    alignItems: 'center',
    marginBottom: 14,
  },
  meterLabel: {
    color: '#A7F3D0',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  meterValue: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: '900',
    marginVertical: 4,
  },
  meterSubtext: {
    color: '#D1FAE5',
    fontSize: 12,
  },
  purgeBtn: {
    backgroundColor: DesignTokens.colors.surfaceElevated,
    borderColor: DesignTokens.colors.accentDanger,
    borderWidth: 1,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 18,
  },
  purgeBtnText: {
    color: DesignTokens.colors.accentDanger,
    fontWeight: '700',
    fontSize: 13,
  },
  logTitle: {
    color: DesignTokens.colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
  },
  logItem: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    marginBottom: 6,
  },
  logType: {
    color: DesignTokens.colors.accentPrimary,
    fontSize: 11,
    fontWeight: '700',
  },
  logDesc: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 12,
    marginVertical: 2,
  },
  logTime: {
    color: DesignTokens.colors.textMuted,
    fontSize: 10,
  },
});
""")

write_file("src/presentation/screens/SettingsScreen.tsx", """import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useSettingsStore } from '../../state/useSettingsStore';
import { DesignTokens } from '../../constants/DesignTokens';
import { isExpoGo } from '../../engine/ai/RuntimeFactory';

export const SettingsScreen: React.FC = () => {
  const { hardwareTier, config } = useSettingsStore();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>System Settings</Text>
      <Text style={styles.subtitle}>Hardware qualification & local runtime engine</Text>

      <View style={styles.section}>
        <Text style={styles.sectionHeader}>Runtime Environment</Text>
        <Text style={styles.row}>Mode: {isExpoGo ? 'Expo Go Simulation (v58.0.5)' : 'Expo Development Build (NDK)'}</Text>
        <Text style={styles.row}>Framework: Expo SDK 58.0.0 (New Architecture)</Text>
        <Text style={styles.row}>Hardware Tier: {hardwareTier}</Text>
        <Text style={styles.row}>Inference Threads: 4 ARM Performance Cores</Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionHeader}>Security Policies</Text>
        <Text style={styles.row}>Zero Egress Firewall: {config.zeroEgressStrict ? 'STRICT' : 'OFF'}</Text>
        <Text style={styles.row}>Tier 2 Reversible Tools: Auto-Approve</Text>
        <Text style={styles.row}>Tier 3 High Risk Tools: Biometric / Interactive Confirm</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DesignTokens.colors.backgroundDark,
    padding: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: DesignTokens.colors.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: DesignTokens.colors.textSecondary,
    marginBottom: 20,
  },
  section: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    marginBottom: 14,
  },
  sectionHeader: {
    color: DesignTokens.colors.accentPrimary,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  row: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 13,
    marginBottom: 6,
  },
});
""")

write_file("src/presentation/navigation/AppNavigator.tsx", """import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, SafeAreaView } from 'react-native';
import { HomeScreen } from '../screens/HomeScreen';
import { MemoryScreen } from '../screens/MemoryScreen';
import { ModelManagerScreen } from '../screens/ModelManagerScreen';
import { PrivacyDashboardScreen } from '../screens/PrivacyDashboardScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { DesignTokens } from '../../constants/DesignTokens';

export const AppNavigator: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'home' | 'memory' | 'models' | 'privacy' | 'settings'>('home');

  const renderScreen = () => {
    switch (activeTab) {
      case 'home':
        return <HomeScreen />;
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
    backgroundColor: DesignTokens.colors.surfaceDark,
    borderTopColor: DesignTokens.colors.borderDark,
    borderTopWidth: 1,
    paddingVertical: 10,
    justifyContent: 'space-around',
  },
  tabItem: {
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  tabLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: DesignTokens.colors.textMuted,
  },
  tabActive: {
    color: DesignTokens.colors.accentPrimary,
    fontWeight: '800',
  },
});
""")

# ==============================================================================
# ROOT APP.TSX
# ==============================================================================

write_file("App.tsx", """import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { AppNavigator } from './src/presentation/navigation/AppNavigator';

export default function App() {
  return (
    <>
      <StatusBar style="light" />
      <AppNavigator />
    </>
  );
}
""")

print("Presentation layer generated successfully.")
