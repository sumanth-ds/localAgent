import type { ToolInvocationRecord } from './tools';
import type { AgentActionPayload } from './agentControl';
import type { ChatAttachment } from './attachments';

export type InferenceSource = 'on-device' | 'cloud' | 'unknown';

export interface ChatMessageItem {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  isStreaming?: boolean;
  isError?: boolean;
  retryPrompt?: string;
  replyToMessageId?: string;
  inferenceSource?: InferenceSource;
  liked?: boolean;
  inferenceBackend?: string;
  modelLabel?: string;
  toolInvocations?: ToolInvocationRecord[];
  actionPayload?: AgentActionPayload;
  attachments?: ChatAttachment[];
}

export interface Conversation {
  id: string;
  title: string;
  lastMessageSnippet: string;
  updatedAt: number;
  messages: ChatMessageItem[];
}
