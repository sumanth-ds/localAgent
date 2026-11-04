import React from 'react';
import { EmptyState } from '../../../shared/ui/Feedback/EmptyState';
import { AppIcon } from '../../../shared/ui/Icon/AppIcon';
import { useTheme } from '../../../shared/theme';

export const DEFAULT_PROMPT_SUGGESTIONS = [
  'What tools can you run offline on this device?',
  'Explain quantum computing in two simple sentences.',
  'Write a short polite meeting reminder.',
  'What is artificial intelligence?',
];

export interface PromptSuggestionsProps {
  onSelectSuggestion: (text: string) => void;
}

export const PromptSuggestions: React.FC<PromptSuggestionsProps> = ({ onSelectSuggestion }) => {
  const theme = useTheme();

  return (
    <EmptyState
      icon={<AppIcon name="brain" size={32} color={theme.accentPrimary} strokeWidth={1.8} />}
      title="Offline Private AI"
      description="Everything is processed on your device. Zero cloud dependencies, zero data leaks."
      suggestions={DEFAULT_PROMPT_SUGGESTIONS}
      onSelectSuggestion={onSelectSuggestion}
    />
  );
};
