import type {
  ToolDisplayKind,
  ToolDisplayAction,
  ToolDisplayDetail,
  ToolDisplayMetadata,
  ToolInvocationRecord,
} from '../../types/tools';

/**
 * Builds a ToolDisplayMetadata record from a raw ToolInvocationRecord and
 * the original (pre-redaction) parameters.
 *
 * This function extracts user-relevant information like contact names, phone
 * numbers, message previews, and last-called timestamps so that tool cards can
 * show rich details while the persisted record still has redacted parameters.
 *
 * @param record   The persisted (redacted) ToolInvocationRecord from storage.
 * @param rawParams The original parameters before redaction — must be passed
 *                  from the caller *before* redactToolParameters() is applied.
 * @param result   The raw (unredacted) tool result, if available.
 */
export function buildToolDisplayMetadata(
  record: ToolInvocationRecord,
  rawParams: Record<string, unknown>,
  result?: unknown,
): ToolDisplayMetadata {
  const kind = determineKind(record.toolName, rawParams);
  const title = record.toolName.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  // Extract contact/phone/message/call info from raw params before redaction
  let contactName: string | undefined;
  let phoneNumber: string | undefined;
  let messagePreview: string | undefined;
  let lastCalledAt: number | undefined;
  let callStatus: string | undefined;
  let callDurationSeconds: number | undefined;
  let queryOrTarget: string | undefined;
  const details: ToolDisplayDetail[] = [];
  const actions: ToolDisplayAction[] = [];

  // Extract from raw parameters
  const paramsEntries = Object.entries(rawParams);
  for (const [key, value] of paramsEntries) {
    if (value === undefined || value === null || value === '') continue;
    const keyLower = key.toLowerCase();
    if (keyLower === 'contact' || keyLower === 'name' || keyLower === 'recipient') {
      contactName = String(value).trim();
    } else if (keyLower === 'phonenumber' || keyLower === 'phone' || keyLower === 'number') {
      phoneNumber = String(value).trim();
    } else if (keyLower === 'message' || keyLower === 'body' || keyLower === 'text') {
      const str = String(value).trim();
      messagePreview = str.substring(0, 80) + (str.length > 80 ? '…' : '');
    } else if (keyLower === 'query' || keyLower === 'title' || keyLower === 'location' || keyLower === 'url') {
      queryOrTarget = String(value).trim();
    }
  }

  // Extract call status, duration, and last-called timestamp from result
  if (result) {
    callStatus = extractCallStatusFromResult(result, kind, record.status);
    callDurationSeconds = extractCallDurationFromResult(result);
    if (phoneNumber || contactName || kind === 'call') {
      lastCalledAt =
        extractLastCalledAtFromResult(result) ??
        (kind === 'call' && isCallInitiatedResult(result) ? record.executedAt : undefined);
    }
  } else if (kind === 'call') {
    callStatus = record.status === 'failed' ? 'Failed' : 'Pending';
  }

  const statusLabel = callStatus ?? formatRecordStatus(record.status);

  // Build kind-specific actions
  actions.push(
    ...buildActionsForKind(
      kind,
      record.toolName,
      rawParams,
      contactName,
      phoneNumber,
      messagePreview,
      lastCalledAt,
      callStatus,
      callDurationSeconds,
      queryOrTarget
    )
  );

  // Add structured details
  if (contactName) {
    details.push({
      label: 'Contact',
      value: contactName,
      actionType: kind === 'sms' ? 'sms' : kind === 'whatsapp' ? 'whatsapp' : 'call',
    });
  }
  if (phoneNumber) {
    details.push({
      label: 'Phone',
      value: phoneNumber,
      actionType: kind === 'sms' ? 'sms' : kind === 'whatsapp' ? 'whatsapp' : 'call',
    });
  }
  if (messagePreview) details.push({ label: 'Message', value: messagePreview });
  if (lastCalledAt) details.push({ label: 'Last called', value: new Date(lastCalledAt).toLocaleString() });
  if (callStatus) details.push({ label: 'Status', value: callStatus });
  if (callDurationSeconds !== undefined) {
    details.push({ label: 'Duration', value: formatDuration(callDurationSeconds) });
  }
  if (kind === 'generic' && queryOrTarget) {
    details.push({ label: 'Target', value: queryOrTarget, actionType: 'rerun' });
  }
  if (kind === 'generic' && !callStatus && statusLabel) {
    details.push({ label: 'Status', value: statusLabel });
  }

  // Determine subtitle
  let subtitle: string | undefined;
  if (lastCalledAt) subtitle = `Last called ${new Date(lastCalledAt).toLocaleDateString()}`;
  else if (contactName) subtitle = `Contact: ${contactName}`;
  else if (queryOrTarget) subtitle = queryOrTarget;

  return {
    kind,
    title,
    subtitle,
    contactName,
    phoneNumber,
    messagePreview,
    lastCalledAt,
    callStatus,
    callDurationSeconds,
    statusLabel,
    details,
    actions,
  };
}

/**
 * Determines the display kind based on the tool name and its parameters.
 */
function determineKind(toolName: string, _rawParams: Record<string, unknown>): ToolDisplayKind {
  const lower = toolName.toLowerCase();
  if (lower.includes('phone') || lower.includes('call')) return 'call';
  if (lower.includes('sms') || lower.includes('message')) return 'sms';
  if (lower.includes('whatsapp')) return 'whatsapp';
  if (lower.includes('contact') || lower.includes('contacts')) return 'contacts';
  return 'generic';
}

function isCallInitiatedResult(result: unknown): boolean {
  if (!result || typeof result !== 'object') return false;
  const value = result as Record<string, unknown>;
  const data = value.data;
  return (
    value.callInitiated === true ||
    (data !== null && typeof data === 'object' && 'callInitiated' in data &&
      data.callInitiated === true) ||
    (typeof value.status === 'string' && value.status.toLowerCase() === 'call_initiated')
  );
}

/**
 * Builds tappable actions appropriate for the given kind.
 */
function buildActionsForKind(
  kind: ToolDisplayKind,
  toolName: string,
  rawParams: Record<string, unknown>,
  contactName?: string,
  phoneNumber?: string,
  messagePreview?: string,
  lastCalledAt?: number,
  callStatus?: string,
  callDurationSeconds?: number,
  queryOrTarget?: string,
): ToolDisplayAction[] {
  const actions: ToolDisplayAction[] = [];

  if (kind === 'generic') {
    if (queryOrTarget || Object.keys(rawParams).length > 0) {
      actions.push({
        type: 'rerun',
        label: `Run ${toolName.replace(/_/g, ' ')} again`,
        toolName,
        params: rawParams,
        message: queryOrTarget,
      });
    }
    return actions;
  }

  if (!contactName && !phoneNumber) return actions;

  switch (kind) {
    case 'call':
      actions.push({
        type: 'call',
        label: contactName ? `Call ${contactName}` : 'Place call',
        phoneNumber,
        contactName,
        lastCalledAt,
        callStatus,
        callDurationSeconds,
      });
      break;

    case 'sms':
      actions.push({
        type: 'sms',
        label: contactName ? `SMS ${contactName}` : 'Send SMS',
        phoneNumber,
        contactName,
        lastCalledAt,
        message: messagePreview,
      });
      break;

    case 'whatsapp':
      actions.push({
        type: 'whatsapp',
        label: contactName ? `WhatsApp ${contactName}` : 'Open WhatsApp',
        phoneNumber,
        contactName,
        message: messagePreview,
        lastCalledAt,
      });
      break;

    case 'contacts':
      actions.push({
        type: 'call',
        label: contactName ? `Call ${contactName}` : 'View contact',
        phoneNumber,
        contactName,
        callStatus,
        callDurationSeconds,
      });
      actions.push({
        type: 'sms',
        label: contactName ? `SMS ${contactName}` : 'Send SMS',
        phoneNumber,
        contactName,
      });
      break;
  }

  return actions;
}

function formatRecordStatus(status: ToolInvocationRecord['status']): string {
  switch (status) {
    case 'success':
      return 'Completed';
    case 'failed':
      return 'Failed';
    case 'rejected':
      return 'Cancelled';
    case 'approved':
      return 'Confirmed';
    case 'pending':
    default:
      return 'Pending';
  }
}

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

function extractCallStatusFromResult(
  result: unknown,
  kind: ToolDisplayKind,
  recordStatus: ToolInvocationRecord['status']
): string | undefined {
  if (!result || typeof result !== 'object') return undefined;
  const obj = result as Record<string, unknown>;
  const data = obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : undefined;
  const rawStatus =
    (typeof obj.callStatus === 'string' && obj.callStatus) ||
    (typeof data?.callStatus === 'string' && data.callStatus) ||
    (typeof obj.status === 'string' && obj.status) ||
    (typeof data?.status === 'string' && data.status);

  if (rawStatus) {
    return rawStatus.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }
  if (kind === 'call' && isCallInitiatedResult(result)) {
    return 'Initiated';
  }
  if (obj.success === true) return 'Completed';
  if (obj.success === false) return 'Failed';
  return formatRecordStatus(recordStatus);
}

function extractCallDurationFromResult(result: unknown): number | undefined {
  if (!result || typeof result !== 'object') return undefined;
  const obj = result as Record<string, unknown>;
  const data = obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : undefined;
  for (const candidate of [
    obj.durationSeconds,
    obj.duration,
    obj.callDuration,
    data?.durationSeconds,
    data?.duration,
    data?.callDuration,
  ]) {
    if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= 0) {
      return candidate;
    }
  }
  return undefined;
}

/**
 * Tries to extract a last-called timestamp from a tool result object.
 * Searches for executedAt, timestamp, or date fields.
 */
function extractLastCalledAtFromResult(result: unknown): number | undefined {
  if (!result || typeof result !== 'object') return undefined;

  const obj = result as Record<string, unknown>;
  // Check common timestamp field names
  for (const key of ['executedAt', 'timestamp', 'date', 'callTime', 'executed_at']) {
    if (key in obj && typeof obj[key] === 'number') {
      return obj[key] as number;
    }
  }

  // If result is an object with nested properties, check recursively
  const checkNested = (obj: Record<string, unknown>): number | undefined => {
    for (const [, value] of Object.entries(obj)) {
      if (typeof value === 'number' && value > 1000000000000 && value < 1e15) {
        // Looks like a timestamp in ms
        return value;
      }
      if (value && typeof value === 'object') {
        const found = checkNested(value as Record<string, unknown>);
        if (found) return found;
      }
    }
    return undefined;
  };

  return checkNested(obj);
}