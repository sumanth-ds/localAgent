import React, { useMemo, useState } from 'react';
import { Text, TouchableOpacity, View, StyleSheet } from 'react-native';
import { ToolRegistry } from '../../../engine/tools/ToolRegistry';
import { useConversationStore } from '../../../state/useConversationStore';
import { useTheme } from '../../../constants/DesignTokens';
import { SettingsScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { SettingsRow, SettingsSection } from './SettingsList';
import type { ToolDryRunResult } from '../../../engine/tools/ToolRegistry';
import { ContentRefinementEngine } from '../../../engine/content/ContentRefinementEngine';

interface ToolDiagnosticsScreenProps {
  onBack: () => void;
}

export const ToolDiagnosticsScreen: React.FC<ToolDiagnosticsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const conversations = useConversationStore((state) => state.conversations);
  const registry = ToolRegistry.getInstance();
  const [revision, setRevision] = useState(0);
  const [dryRunResults, setDryRunResults] = useState<ToolDryRunResult[]>([]);
  const issues = useMemo(() => registry.validate(), [registry, revision]);
  const tools = useMemo(() => registry.getStatusReport(), [registry, revision]);
  const refinementDecision = ContentRefinementEngine.getInstance().getLastDecision();
  const attachments = conversations.flatMap((conversation) =>
    conversation.messages.flatMap((message) => message.attachments || [])
  );
  const passed = tools.filter((tool) => tool.registered && tool.schemaValid && tool.timeoutMs > 0).length;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader title="Tool diagnostics" subtitle="Local registry, execution, and attachment health" onBack={onBack} />
      <SettingsScrollView>
        <SettingsSection title="Registry self-test · no actions executed">
          <SettingsRow
            icon={issues.length === 0 ? 'check-circle' : 'alert'}
            title={issues.length === 0 ? 'Registry validation passed' : 'Registry validation found issues'}
            description={`${passed}/${tools.length} handlers, schemas, permissions, risk levels, and timeouts checked`}
            value={issues.length === 0 ? 'OK' : `${issues.length} issues`}
          />
          {issues.map((issue, index) => (
            <SettingsRow key={`issue-${index}`} title="Validation issue" description={issue} danger last={index === issues.length - 1} />
          ))}
          <TouchableOpacity
            style={[styles.refreshButton, { backgroundColor: theme.activeTabBg }]}
            onPress={() => setRevision((value) => value + 1)}
            accessibilityRole="button"
            accessibilityLabel="Refresh tool diagnostics"
          >
            <Text style={[styles.refreshText, { color: theme.accentPrimary }]}>Refresh diagnostics</Text>
          </TouchableOpacity>
        </SettingsSection>

        <SettingsSection title="Registered tools">
          {tools.map((tool, index) => (
            <SettingsRow
              key={tool.canonicalId}
              icon={tool.lastExecution?.status === 'failed' ? 'alert' : 'activity'}
              title={tool.canonicalId}
              description={[
                `${tool.registered ? 'REGISTERED' : 'MISSING'} · ${tool.handler}`,
                `Permission: ${tool.permission}`,
                `Risk: Tier ${tool.riskLevel} · Schema: ${tool.schemaValid ? 'valid' : 'missing'} · Timeout: ${tool.timeoutMs} ms`,
                tool.lastExecution
                  ? `Last run: ${tool.lastExecution.durationMs} ms · ${tool.lastExecution.status} · schema ${tool.lastExecution.schemaStatus} · permission ${tool.lastExecution.permissionStatus} · retries ${tool.lastExecution.retryCount}${tool.lastExecution.errorCode ? ` · ${tool.lastExecution.errorCode}` : ''}`
                  : 'Last run: not yet executed',
              ].join('\n')}
              last={index === tools.length - 1}
            />
          ))}
        </SettingsSection>

        <SettingsSection title="Safe dry-run checks">
          <SettingsRow
            title="Reminder create"
            description="Validates the canonical reminder tool and its parameters; does not schedule a notification."
            onPress={() => setDryRunResults((results) => [
              ...results,
              registry.dryRun({ tool: 'reminders.create', params: { title: 'Diagnostic only', dueTime: 'tomorrow at 5 PM' } }),
            ])}
          />
          <SettingsRow
            title="Email draft"
            description="Validates compose alias, schema, and confirmation requirement; does not open or send email."
            onPress={() => setDryRunResults((results) => [
              ...results,
              registry.dryRun({ tool: 'compose_email', params: { to: 'diagnostic@example.invalid', subject: 'Dry run', body: 'No message sent.' } }),
            ])}
            last={dryRunResults.length === 0}
          />
          {dryRunResults.map((result, index) => (
            <SettingsRow
              key={`dry-run-${index}`}
              title={`${result.canonicalId} · ${result.valid ? 'VALID' : 'INVALID'}`}
              description={`Permission: ${result.permissionStatus} · Confirmation: ${result.confirmationRequired ? 'required' : 'not required'} · Execution: not run${result.errors.length ? ` · ${result.errors.join('; ')}` : ''}`}
              last={index === dryRunResults.length - 1}
            />
          ))}
        </SettingsSection>

        <SettingsSection title="Attachment diagnostics">
          <SettingsRow
            icon="paperclip"
            title={`${attachments.length} persisted attachments`}
            description={attachments.length
              ? attachments.map((attachment) => `${attachment.type}: ${attachment.originalName} · ${attachment.status}`).join('\n')
              : 'No attachment records in saved conversations'}
            last
          />
        </SettingsSection>
        <SettingsSection title="Content refinement">
          <SettingsRow
            icon="activity"
            title={refinementDecision ? refinementDecision.decision : 'No refinement requested yet'}
            description={refinementDecision
              ? `${refinementDecision.skillId}.${refinementDecision.operation} · ${refinementDecision.reason} · estimated ${refinementDecision.estimatedLatency ?? 0} ms`
              : 'Refinement decisions and model calls are recorded here for this app session.'}
            last
          />
        </SettingsSection>
      </SettingsScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  refreshButton: { minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 12, marginBottom: 10 },
  refreshText: { fontSize: 13, fontWeight: '700' },
});
