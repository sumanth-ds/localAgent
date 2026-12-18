import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { useTheme, DesignTokens } from '../../../../shared/theme';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { AppIcon } from '../../../components/AppIcon';
import { SkillRegistry } from '../../../../engine/skills/SkillRegistry';
import { ToolWorkspaceLayout } from '../components/ToolWorkspaceLayout';

interface ContactEntry {
  id?: string;
  name: string;
  phoneNumbers?: string[];
  emails?: string[];
}

interface ContactsToolViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
  onExecutePrompt?: (prompt: string) => void;
}

export const ContactsToolView: React.FC<ContactsToolViewProps> = ({
  onBack,
  onOpenDetails,
  onExecutePrompt,
}) => {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [contacts, setContacts] = useState<ContactEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const searchContacts = useCallback(async (q: string) => {
    setLoading(true);
    setStatusMsg(null);
    try {
      const res = await SkillRegistry.getInstance().executeSkill(
        'contacts',
        'search',
        { query: q.trim() || 'a' },
        { sessionId: `contacts-${Date.now()}`, timestamp: Date.now(), isConfirmedByUser: true }
      );
      const data = res.data as { contacts?: ContactEntry[] } | undefined;
      if (Array.isArray(data?.contacts)) {
        setContacts(data.contacts);
      } else {
        setContacts([]);
        setStatusMsg(res.message);
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to load contacts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void searchContacts('');
  }, [searchContacts]);

  return (
    <ToolWorkspaceLayout
      title="Contacts"
      subtitle="On-device address book"
      icon="users"
      onBack={onBack}
      onOpenDetails={onOpenDetails}
    >
      <View style={[styles.searchBox, { backgroundColor: theme.glassTintSecondary, borderColor: theme.glassBorderStrong }]}>
        <AppIcon name="search" size={16} color={theme.textMuted} />
        <TextInput
          style={[styles.searchInput, { color: theme.textPrimary }]}
          value={query}
          onChangeText={(text) => {
            setQuery(text);
            void searchContacts(text);
          }}
          placeholder="Search contacts by name or number..."
          placeholderTextColor={theme.textMuted}
        />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.accentPrimary} />
        </View>
      ) : (
        <FlatList
          data={contacts}
          keyExtractor={(item, idx) => item.id || `${item.name}-${idx}`}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.center}>
              <AppIcon name="users" size={32} color={theme.textMuted} />
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                {statusMsg || 'No matching contacts found.'}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const initial = (item.name || '?').charAt(0).toUpperCase();
            const phone = item.phoneNumbers?.[0];
            return (
              <View style={[styles.card, { backgroundColor: theme.glassTint, borderColor: theme.glassBorderStrong }]}>
                <View style={[styles.avatar, { backgroundColor: theme.accentSoft }]}>
                  <Text style={[styles.avatarText, { color: theme.accentPrimary }]}>{initial}</Text>
                </View>
                <View style={styles.info}>
                  <Text style={[styles.name, { color: theme.textPrimary }]} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={[styles.sub, { color: theme.textSecondary }]} numberOfLines={1}>
                    {phone || item.emails?.[0] || 'No number'}
                  </Text>
                </View>
                <View style={styles.actions}>
                  <TouchableOpacity
                    style={[styles.actionBtn, { backgroundColor: theme.accentSoft }]}
                    onPress={() => {
                      triggerHaptic('light');
                      onExecutePrompt?.(`Call ${item.name}`);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Call ${item.name}`}
                  >
                    <AppIcon name="phone" size={16} color={theme.accentPrimary} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.actionBtn, { backgroundColor: theme.glassTintSecondary }]}
                    onPress={() => {
                      triggerHaptic('light');
                      onExecutePrompt?.(`Send SMS to ${item.name}`);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Message ${item.name}`}
                  >
                    <AppIcon name="message-circle" size={16} color={theme.textPrimary} />
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
        />
      )}
    </ToolWorkspaceLayout>
  );
};

const styles = StyleSheet.create({
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    margin: DesignTokens.spacing.md,
    paddingHorizontal: 12,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14 },
  listContent: { paddingHorizontal: DesignTokens.spacing.md, paddingBottom: 32, gap: 10 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    gap: 12,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 16, fontWeight: '700' },
  info: { flex: 1 },
  name: { fontSize: 15, fontWeight: '700' },
  sub: { fontSize: 12, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 8 },
  actionBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: { alignItems: 'center', justifyContent: 'center', padding: 32, gap: 8 },
  emptyText: { fontSize: 13, textAlign: 'center' },
});
