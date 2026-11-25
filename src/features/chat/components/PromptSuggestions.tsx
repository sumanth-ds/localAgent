import React from 'react';
import { EmptyState } from '../../../shared/ui/Feedback/EmptyState';
import { AppIcon } from '../../../shared/ui/Icon/AppIcon';
import { useTheme } from '../../../shared/theme';

export const PromptSuggestions: React.FC = () => {
  const theme = useTheme();

  return (
    <EmptyState
      icon={<AppIcon name="sparkles" size={32} color={theme.accentPrimary} strokeWidth={1.8} />}
      title="Offline Private AI"
      description="Everything is processed on your device. Zero cloud dependencies, zero data leaks."
    />
  );
};
