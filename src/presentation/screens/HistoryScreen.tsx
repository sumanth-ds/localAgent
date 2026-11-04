import React from 'react';
import { View, StyleSheet } from 'react-native';
import { EmptyState } from '../../shared/ui/Feedback/EmptyState';
import { AppIcon } from '../../shared/ui/Icon/AppIcon';
import { useTheme } from '../../shared/theme';

export interface HistoryScreenProps {
  onSelectConversation?: (id: string) => void;
}

export const HistoryScreen: React.FC<HistoryScreenProps> = () => {
  const theme = useTheme();
  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <EmptyState
        icon={<AppIcon name="history" size={32} color={theme.accentPrimary} />}
        title="Conversation History"
        description="Access and manage your saved conversations from the slide-out drawer on the Chat tab."
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
