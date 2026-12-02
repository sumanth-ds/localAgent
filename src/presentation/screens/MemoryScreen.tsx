import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Switch,
} from 'react-native';
import { SettingsScrollView as ScrollView } from './settings/SettingsScrollView';
import { SettingsRow, SettingsSection } from './settings/SettingsList';
import { CustomPopupModal } from '../components/CustomPopupModal';
import { useMemoryStore } from '../../state/useMemoryStore';
import { useConversationStore } from '../../state/useConversationStore';
import { useTheme } from '../../shared/theme';
import type { MemoryScope } from '../../types/memory';
import { CURRENT_PROJECT_ID } from '../../engine/memory/ContextManager';
import { diagnosticsEnabled } from '../../config/featureFlags';

export const MemoryScreen: React.FC = () => {
  const theme = useTheme();
  const {
    memories,
    memoryEnabled,
    hydrated,
    storageError,
    lastRequestDiagnostics,
    setMemoryEnabled,
    deleteMemory,
    deleteMemories,
    disableMemory,
    enableMemory,
    updateMemory,
  } = useMemoryStore();
  const conversationId = useConversationStore((state) => state.activeConversationId);
  const [scope, setScope] = useState<'all' | MemoryScope>('all');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');

  // Custom popup states
  const [popupNotice, setPopupNotice] = useState<{
    title: string;
    message: string;
    icon?: 'alert' | 'info' | 'check-circle';
    iconColor?: string;
  } | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [clearScopeVisible, setClearScopeVisible] = useState(false);

  const scoped = useMemo(
    () =>
      memories.filter(
        (item) =>
          (scope === 'all' || item.scope === scope) &&
          (scope !== 'project' || item.projectId === CURRENT_PROJECT_ID) &&
          `${item.factText} ${item.category}`.toLowerCase().includes(search.trim().toLowerCase())
      ),
    [memories, scope, conversationId, search]
  );

  const confirmDeleteMemory = () => {
    if (deleteTargetId) {
      deleteMemory(deleteTargetId);
      setDeleteTargetId(null);
    }
  };

  const confirmClearScope = async () => {
    setClearScopeVisible(false);
    try {
      await deleteMemories(scoped.map((item) => item.id));
    } catch {
      setPopupNotice({
        title: 'Could not delete memories',
        message: 'Please check your memory vault status.',
        icon: 'alert',
        iconColor: theme.accentDanger,
      });
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Preferences */}
        <SettingsSection title="Preferences">
          <SettingsRow
            icon="brain"
            title="Use saved memory"
            description="When enabled, preferences and facts are remembered and recalled offline"
            right={
              <Switch
                value={memoryEnabled}
                onValueChange={setMemoryEnabled}
                thumbColor={memoryEnabled ? theme.accentPrimary : theme.cardBorder}
                trackColor={{ false: theme.border, true: theme.activeTabBg }}
              />
            }
            last
          />
        </SettingsSection>

        {/* Vault Status & Security */}
        <SettingsSection title="Vault security">
          <SettingsRow
            icon="shield"
            title="Hardware encryption"
            description="Stored in hardware-backed secure storage. Never uploaded."
            value="AES-256"
          />
          <SettingsRow
            icon="database"
            title="Vault status"
            description={
              storageError
                ? storageError
                : hydrated
                ? 'Unlocked and ready for local queries'
                : 'Opening encrypted vault…'
            }
            value={hydrated ? 'Ready' : 'Standby'}
            last
          />
        </SettingsSection>

        {diagnosticsEnabled && (
          <SettingsSection title="Memory diagnostics · development">
            <SettingsRow
              icon="info"
              title="Current request"
              description={`Conversation: ${lastRequestDiagnostics.conversationId || 'none'} · Messages available: ${lastRequestDiagnostics.messagesAvailable}`}
            />
            <SettingsRow
              title="Retrieval"
              description={`Retrieved ${lastRequestDiagnostics.memoriesRetrieved} · injected ${lastRequestDiagnostics.memoriesInjected} · ignored ${lastRequestDiagnostics.memoriesIgnored} · ${lastRequestDiagnostics.retrievalLatencyMs} ms`}
            />
            <SettingsRow
              title="Automatic memory"
              description={`Candidates ${lastRequestDiagnostics.candidatesConsidered} · saved ${lastRequestDiagnostics.memoriesSaved}`}
            />
            <SettingsRow
              title="Context injected"
              description={`${lastRequestDiagnostics.contextItemsInjected} items including recent conversation messages`}
              last
            />
          </SettingsSection>
        )}

        {/* Scope Filter */}
        <SettingsSection title="Scope filter">
          <SettingsRow
            title="All Memories"
            description="Show saved memories across global, project, and chat scopes"
            value={scope === 'all' ? 'Selected' : undefined}
            onPress={() => setScope('all')}
          />
          <SettingsRow
            title="Global"
            description="Available across all conversations and skills"
            value={scope === 'global' ? 'Selected' : undefined}
            onPress={() => setScope('global')}
          />
          <SettingsRow
            title="Project"
            description="Shared across this workspace, separated from personal memory"
            value={scope === 'project' ? 'Selected' : undefined}
            onPress={() => setScope('project')}
          />
          <SettingsRow
            title="Chats"
            description="Scoped exclusively to the current active chat session"
            value={scope === 'conversation' ? 'Selected' : undefined}
            onPress={() => setScope('conversation')}
            last
          />
        </SettingsSection>

        {/* Search Bar */}
        <SettingsSection title="Search vault">
          <View style={styles.searchBox}>
            <TextInput
              style={[
                styles.searchInput,
                {
                  backgroundColor: theme.inputBg,
                  borderColor: theme.inputBorder,
                  color: theme.textPrimary,
                },
              ]}
              placeholder={`Search ${scope} memories…`}
              placeholderTextColor={theme.textMuted}
              value={search}
              onChangeText={setSearch}
            />
          </View>
        </SettingsSection>

        {/* Saved Memories List */}
        <SettingsSection
          title={`Saved memories · ${scope} (${scoped.length})`}
        >
          {scoped.length === 0 ? (
            <SettingsRow
              icon="info"
              title="Nothing saved here yet"
              description="Tell the assistant “Remember that…” or add a memory above."
              last
            />
          ) : (
            scoped.map((item, index) => {
              const isEditing = editingId === item.id;
              return (
                <SettingsRow
                  key={item.id}
                  icon="database"
                  title={item.factText}
                  description={`${item.category.replace('_', ' ')} · ${
                    item.source === 'explicit_user' ? 'Direct input' : 'Assistant learned'
                  } · ID: auto`}
                  value={item.isActive ? 'Active' : 'Disabled'}
                  last={index === scoped.length - 1}
                  footer={
                    isEditing ? (
                      <View style={styles.editBox}>
                        <TextInput
                          value={editText}
                          onChangeText={setEditText}
                          multiline
                          style={[
                            styles.factInput,
                            {
                              backgroundColor: theme.inputBg,
                              borderColor: theme.inputBorder,
                              color: theme.textPrimary,
                            },
                          ]}
                        />
                        <View style={styles.actionRow}>
                          <TouchableOpacity
                            style={[styles.smallBtn, { backgroundColor: theme.accentPrimary }]}
                            onPress={() => {
                              updateMemory(item.id, { factText: editText.trim() });
                              setEditingId(null);
                            }}
                            accessibilityRole="button"
                            accessibilityLabel="Save edited fact"
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          >
                            <Text style={[styles.smallBtnText, { color: theme.primaryActionText }]}>Save</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.smallBtn, { backgroundColor: theme.surfaceElevated }]}
                            onPress={() => setEditingId(null)}
                            accessibilityRole="button"
                            accessibilityLabel="Cancel editing"
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          >
                            <Text style={[styles.smallBtnText, { color: theme.textSecondary }]}>Cancel</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : (
                      <View style={styles.actionRow}>
                        <TouchableOpacity
                          onPress={() => {
                            setEditingId(item.id);
                            setEditText(item.factText);
                          }}
                          accessibilityRole="button"
                          accessibilityLabel="Edit memory fact"
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Text style={[styles.actionText, { color: theme.accentPrimary }]}>Edit</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => {
                            const choices = ['permanent', 'long_term', 'temporary', 'session_only'] as const;
                            const next = choices[(choices.indexOf(item.lifetime) + 1) % choices.length];
                            updateMemory(item.id, {
                              lifetime: next,
                              expiresAt: next === 'temporary' ? Date.now() + 7 * 24 * 60 * 60 * 1000 : undefined,
                            });
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`Change lifetime from ${item.lifetime}`}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Text style={[styles.actionText, { color: theme.textSecondary }]}>
                            Expiry ({item.lifetime})
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => (item.isActive ? disableMemory(item.id) : enableMemory(item.id))}
                          accessibilityRole="button"
                          accessibilityLabel={`${item.isActive ? 'Disable' : 'Enable'} memory fact`}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Text style={[styles.actionText, { color: theme.textSecondary }]}>
                            {item.isActive ? 'Disable' : 'Enable'}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => setDeleteTargetId(item.id)}
                          accessibilityRole="button"
                          accessibilityLabel="Delete memory fact"
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Text style={[styles.actionText, { color: theme.accentDanger }]}>Delete</Text>
                        </TouchableOpacity>
                      </View>
                    )
                  }
                />
              );
            })
          )}
        </SettingsSection>

        {/* Clear Section Action */}
        {scoped.length > 0 ? (
          <SettingsSection title="Section cleanup">
            <SettingsRow
              icon="trash"
              title={`Clear all ${scope} memories`}
              description={`Permanently deletes all ${scoped.length} memories in this section`}
              danger
              onPress={() => setClearScopeVisible(true)}
              last
            />
          </SettingsSection>
        ) : null}
      </ScrollView>

      {/* Notice Popup Modal */}
      <CustomPopupModal
        visible={!!popupNotice}
        title={popupNotice?.title || ''}
        message={popupNotice?.message || ''}
        icon={popupNotice?.icon || 'info'}
        iconColor={popupNotice?.iconColor || theme.accentPrimary}
        onDismiss={() => setPopupNotice(null)}
        actions={[
          {
            text: 'OK',
            style: 'primary',
            onPress: () => setPopupNotice(null),
          },
        ]}
      />

      {/* Delete Single Memory Modal */}
      <CustomPopupModal
        visible={!!deleteTargetId}
        title="Delete memory?"
        message="This will permanently delete this memory from your device's encrypted vault."
        icon="trash"
        iconColor={theme.accentDanger}
        onDismiss={() => setDeleteTargetId(null)}
        actions={[
          {
            text: 'Cancel',
            style: 'cancel',
            onPress: () => setDeleteTargetId(null),
          },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: confirmDeleteMemory,
          },
        ]}
      />

      {/* Clear Scope Section Modal */}
      <CustomPopupModal
        visible={clearScopeVisible}
        title={`Clear all ${scope} memories?`}
        message={`This will permanently delete all ${scoped.length} ${scope} memories from this device.`}
        icon="trash"
        iconColor={theme.accentDanger}
        onDismiss={() => setClearScopeVisible(false)}
        actions={[
          {
            text: 'Cancel',
            style: 'cancel',
            onPress: () => setClearScopeVisible(false),
          },
          {
            text: 'Delete all',
            style: 'destructive',
            onPress: confirmClearScope,
          },
        ]}
      />
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 100,
  },
  factInput: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    minHeight: 60,
    textAlignVertical: 'top',
  },
  searchBox: {
    paddingVertical: 4,
  },
  searchInput: {
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    height: 44,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 16,
    paddingTop: 6,
    alignItems: 'center',
  },
  actionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  editBox: {
    gap: 10,
    paddingTop: 6,
  },
  smallBtn: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
