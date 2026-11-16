import type { ToolInvocationRecord } from './tools';
import type { AgentActionPayload } from './agentControl';
import type { ChatAttachment } from './attachments';

export interface ChatMessageItem {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  isStreaming?: boolean;
  isError?: boolean;
  retryPrompt?: string;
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
