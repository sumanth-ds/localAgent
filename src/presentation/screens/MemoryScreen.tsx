import React, { useState } from 'react';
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
