import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, TextInput, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { useMemoryStore } from '../../state/useMemoryStore';
import { useConversationStore } from '../../state/useConversationStore';
import { useTheme, Typography } from '../../constants/DesignTokens';
import type { MemoryRecord, MemoryScope } from '../../types/memory';
import { CURRENT_PROJECT_ID } from '../../engine/memory/ContextManager';
import { MemoryEngine } from '../../engine/memory/MemoryEngine';

const SCOPES: { id: MemoryScope; label: string }[] = [
  { id: 'global', label: 'Global' }, { id: 'project', label: 'Project' }, { id: 'conversation', label: 'Chats' },
];

export const MemoryScreen: React.FC = () => {
  const theme = useTheme();
  const { memories, memoryEnabled, hydrated, storageError, lastRetrievalDiagnostics, lastRetrievalQuery, setMemoryEnabled, deleteMemory, deleteMemories, disableMemory, enableMemory, addMemory, updateMemory } = useMemoryStore();
  const conversationId = useConversationStore((state) => state.activeConversationId);
  const [scope, setScope] = useState<MemoryScope>('global');
  const [search, setSearch] = useState('');
  const [newFact, setNewFact] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');

  const scoped = useMemo(() => memories.filter((item) => item.scope === scope &&
    (scope !== 'project' || item.projectId === CURRENT_PROJECT_ID) &&
    `${item.factText} ${item.category}`.toLowerCase().includes(search.trim().toLowerCase())), [memories, scope, conversationId, search]);
  const recentlyUsed = useMemo(() => memories.filter((item) => item.isActive && item.lastUsedAt)
    .sort((left, right) => (right.lastUsedAt || 0) - (left.lastUsedAt || 0)).slice(0, 3), [memories]);

  const addFact = () => {
    if (!newFact.trim()) return;
    if (scope === 'conversation' && !conversationId) {
      Alert.alert('No open chat', 'Open a chat before saving conversation memory.');
      return;
    }
    if (!useMemoryStore.getState().hydrated) {
      Alert.alert('Memory vault is opening', 'Wait a moment, then save again.');
      return;
    }
    const saved = addMemory(newFact, MemoryEngine.inferCategory(newFact), {
      scope,
      kind: MemoryEngine.inferKind(newFact),
      projectId: scope === 'project' ? CURRENT_PROJECT_ID : undefined,
      conversationId: scope === 'conversation' ? conversationId || undefined : undefined,
      source: 'explicit_user',
      importance: 0.85,
      lifetime: 'long_term',
    });
    if (saved) setNewFact('');
    else Alert.alert(storageError ? 'Memory is unavailable' : 'Memory is off', storageError || 'Turn memory on to save this item.');
  };

  const clearScope = () => Alert.alert('Delete saved memories?', `This permanently deletes ${scope} memories from this device.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      try { await deleteMemories(scoped.map((item) => item.id)); }
      catch { Alert.alert('Memory could not be deleted', 'Open Memory settings to see the vault status.'); }
    } },
  ]);

  const renderItem = ({ item }: { item: MemoryRecord }) => (
    <View style={[styles.card, { backgroundColor: 'transparent', borderColor: theme.border, opacity: item.isActive ? 1 : 0.65 }]}>
      <View style={styles.cardHeader}>
        <Text style={[styles.categoryBadge, { color: theme.accentSecondary, backgroundColor: theme.surfaceElevated }]}>{item.kind || item.category.replace('_', ' ')}</Text>
        <Text style={[styles.scopeBadge, { color: theme.textMuted }]}>{item.source === 'explicit_user' ? 'YOU SAVED' : item.source.toUpperCase()}</Text>
      </View>
      {editingId === item.id ? (
        <View>
          <TextInput value={editText} onChangeText={setEditText} multiline style={[styles.input, { color: theme.textPrimary, borderColor: theme.inputBorder }]} />
          <View style={styles.inlineActions}>
            <TextAction title="Save" color={theme.accentPrimary} onPress={() => { updateMemory(item.id, { factText: editText.trim() }); setEditingId(null); }} />
            <TextAction title="Cancel" color={theme.textMuted} onPress={() => setEditingId(null)} />
          </View>
        </View>
      ) : <Text style={[styles.factText, { color: theme.textPrimary }]}>{item.factText}</Text>}
      <Text style={[styles.meta, { color: theme.textMuted }]}>
        {item.scope}{item.conversationId ? ` · chat ${item.conversationId}` : ''} · {item.lifetime.replace('_', ' ')}{item.expiresAt && item.expiresAt <= Date.now() ? ' · expired' : ''} · confidence {Math.round(item.confidence * 100)}% · importance {Math.round(item.importance * 100)}%{item.lastUsedAt ? ` · used ${item.accessCount} times` : ''}
      </Text>
      <View style={styles.inlineActions}>
        <TextAction title="Edit" color={theme.accentPrimary} onPress={() => { setEditingId(item.id); setEditText(item.factText); }} />
        <TextAction title="Change expiry" color={theme.textSecondary} onPress={() => {
          const choices = ['permanent', 'long_term', 'temporary', 'session_only'] as const;
          const next = choices[(choices.indexOf(item.lifetime) + 1) % choices.length];
          updateMemory(item.id, { lifetime: next, expiresAt: next === 'temporary' ? Date.now() + 7 * 24 * 60 * 60 * 1000 : undefined });
        }} />
        <TextAction title={item.isActive ? 'Disable' : 'Enable'} color={theme.textSecondary} onPress={() => item.isActive ? disableMemory(item.id) : enableMemory(item.id)} />
        <TextAction title="Delete" color={theme.accentDanger} onPress={() => deleteMemory(item.id)} />
      </View>
      {!!item.previousValue && <Text style={[styles.meta, { color: theme.textMuted }]}>Updated from: {item.previousValue}</Text>}
    </View>
  );

  return (
    <KeyboardAvoidingView style={[styles.container, { backgroundColor: theme.background }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={styles.controlRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Use saved memory</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>Only relevant items are added to a local model prompt.</Text>
        </View>
        <TouchableOpacity onPress={() => setMemoryEnabled(!memoryEnabled)} style={[styles.toggle, { backgroundColor: memoryEnabled ? theme.accentPrimary : theme.surfaceElevated }]} accessibilityRole="switch" accessibilityState={{ checked: memoryEnabled }}>
          <Text style={styles.toggleText}>{memoryEnabled ? 'On' : 'Off'}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.tabs}>
        {SCOPES.map((item) => (
          <TouchableOpacity key={item.id} onPress={() => setScope(item.id)} style={[styles.tab, { backgroundColor: scope === item.id ? theme.activeTabBg : theme.surfaceElevated }]}>
            <Text style={{ color: scope === item.id ? theme.accentPrimary : theme.textSecondary, ...Typography.smallMeta }}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={[styles.scopeDescription, { color: theme.textMuted }]}>
        {scope === 'global' ? 'Available across chats when relevant.' : scope === 'project' ? 'Shared across this app project, separate from personal memory.' : 'Saved per chat. Only matching chat memories are recalled.'}
      </Text>
      <Text style={[styles.securityNote, { color: theme.textMuted }]}>Encrypted on this device. The encryption key is stored in system secure storage; memory is never uploaded.</Text>
      {!hydrated && <Text style={[styles.securityNote, { color: theme.textSecondary }]}>Opening encrypted memory vault…</Text>}
      {!!storageError && <Text accessibilityRole="alert" style={[styles.error, { color: theme.accentDanger }]}>Memory vault unavailable: {storageError} You can clear it to start a new vault.</Text>}
      {!!recentlyUsed.length && <View style={[styles.recentBox, { backgroundColor: theme.surfaceElevated }]}>
        <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>Recently used</Text>
        {recentlyUsed.map((item) => <Text key={item.id} style={[styles.meta, { color: theme.textMuted }]}>{item.scope} · {item.factText}</Text>)}
      </View>}

      <TextInput style={[styles.searchBar, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.textPrimary }]} placeholder="Search this memory section" placeholderTextColor={theme.textMuted} value={search} onChangeText={setSearch} />
      <View style={styles.addSection}>
        <TextInput style={[styles.input, styles.newFactInput, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.textPrimary }]} placeholder={`Add ${scope} memory…`} placeholderTextColor={theme.textMuted} value={newFact} onChangeText={setNewFact} multiline />
        <TouchableOpacity style={[styles.addBtn, { backgroundColor: theme.accentPrimary }]} onPress={addFact}><Text style={styles.addBtnText}>Save</Text></TouchableOpacity>
      </View>

      <View style={styles.listHeader}>
        <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>{scoped.length} {scope} memories</Text>
        {!!scoped.length && <TextAction title="Clear section" color={theme.accentDanger} onPress={clearScope} />}
      </View>
      {!!lastRetrievalQuery && <View style={[styles.diagnostics, { backgroundColor: theme.surfaceElevated }]}>
        <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>Last retrieval</Text>
        <Text style={[styles.meta, { color: theme.textMuted }]}>Query: {lastRetrievalQuery}</Text>
        {lastRetrievalDiagnostics.slice(0, 3).map((entry) => {
          const record = memories.find((item) => item.id === entry.memoryId);
          return record ? <Text key={entry.memoryId} style={[styles.meta, { color: theme.textMuted }]}>{entry.scope} · {entry.source} · {Math.round(entry.confidence * 100)}% confidence · {Math.round(entry.importance * 100)}% importance · {entry.reason}: {record.factText}</Text> : null;
        })}
        {!lastRetrievalDiagnostics.length && <Text style={[styles.meta, { color: theme.textMuted }]}>No relevant saved memories were retrieved.</Text>}
      </View>}
      <FlatList data={scoped} keyExtractor={(item) => item.id} renderItem={renderItem} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" ListEmptyComponent={<Text style={[styles.empty, { color: theme.textMuted }]}>Nothing saved here yet. Tell the assistant “Remember that…” or add a memory above.</Text>} />
    </KeyboardAvoidingView>
  );
};

const TextAction = ({ title, color, onPress }: { title: string; color: string; onPress: () => void }) => (
  <TouchableOpacity onPress={onPress} accessibilityRole="button"><Text style={[styles.actionText, { color }]}>{title}</Text></TouchableOpacity>
);

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  controlRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  sectionTitle: { ...Typography.secondary, fontWeight: '700' },
  subtitle: { ...Typography.smallMeta, marginTop: 3 },
  toggle: { minWidth: 54, alignItems: 'center', paddingHorizontal: 11, paddingVertical: 8, borderRadius: 18 },
  toggleText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 10 },
  scopeDescription: { ...Typography.smallMeta, marginVertical: 8 },
  securityNote: { ...Typography.smallMeta, fontSize: 10, marginBottom: 10 },
  searchBar: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 10 },
  addSection: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, minHeight: 42 },
  newFactInput: { flex: 1, maxHeight: 96 },
  addBtn: { paddingHorizontal: 15, minHeight: 42, justifyContent: 'center', borderRadius: 9 },
  addBtnText: { color: '#FFF', fontWeight: '700' },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  list: { paddingBottom: 30 },
  card: { borderBottomWidth: StyleSheet.hairlineWidth, borderRadius: 0, paddingHorizontal: 0, paddingVertical: 14, marginBottom: 0 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 7 },
  categoryBadge: { fontSize: 10, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, fontWeight: '700', textTransform: 'uppercase' },
  scopeBadge: { fontSize: 9, fontWeight: '700' },
  factText: { ...Typography.body, marginBottom: 6 },
  meta: { ...Typography.smallMeta, fontSize: 10, marginTop: 3 },
  inlineActions: { flexDirection: 'row', gap: 16, marginTop: 9 },
  actionText: { fontSize: 12, fontWeight: '600' },
  empty: { ...Typography.secondary, textAlign: 'center', padding: 22 },
  error: { ...Typography.smallMeta, marginBottom: 10 },
  diagnostics: { padding: 10, borderRadius: 10, gap: 5, marginBottom: 9 },
  recentBox: { padding: 10, borderRadius: 10, gap: 5, marginBottom: 9 },
});
