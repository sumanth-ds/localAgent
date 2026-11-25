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

  // Extract contact/phone/message info from raw params before redaction
  let contactName: string | undefined;
  let phoneNumber: string | undefined;
  let messagePreview: string | undefined;
  let lastCalledAt: number | undefined;
  const details: ToolDisplayDetail[] = [];
  const actions: ToolDisplayAction[] = [];

  // Extract from raw parameters
  const paramsEntries = Object.entries(rawParams);
  for (const [key, value] of paramsEntries) {
    const keyLower = key.toLowerCase();
    if (keyLower === 'contact' || keyLower === 'name') {
      contactName = String(value).trim();
    } else if (keyLower === 'phonenumber' || keyLower === 'phone' || keyLower === 'number') {
      phoneNumber = String(value).trim();
    } else if (keyLower === 'message' || keyLower === 'body' || keyLower === 'text' || keyLower === 'query') {
      messagePreview = String(value).trim().substring(0, 80) + (String(value).trim().length > 80 ? '…' : '');
    }

  }

  // If we have a phone number and a result with call log info, try to get last called time
  if (phoneNumber && result) {
    lastCalledAt =
      extractLastCalledAtFromResult(result) ??
      (kind === 'call' && isCallInitiatedResult(result) ? record.executedAt : undefined);
  }

  // Build kind-specific actions
  actions.push(...buildActionsForKind(kind, contactName, phoneNumber, messagePreview, lastCalledAt));

  // Add details if we have info
  if (contactName) details.push({ label: 'Contact', value: contactName });
  if (phoneNumber) details.push({ label: 'Phone', value: phoneNumber });
  if (messagePreview) details.push({ label: 'Message', value: messagePreview });
  if (lastCalledAt) details.push({ label: 'Last called', value: new Date(lastCalledAt).toLocaleString() });

  // Determine subtitle
  let subtitle: string | undefined;
  if (lastCalledAt) subtitle = `Last called ${new Date(lastCalledAt).toLocaleDateString()}`;
  else if (contactName) subtitle = `Contact: ${contactName}`;

  return {
    kind,
    title,
    subtitle,
    contactName,
    phoneNumber,
    messagePreview,
    lastCalledAt,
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
  contactName?: string,
  phoneNumber?: string,
  messagePreview?: string,
  lastCalledAt?: number,
): ToolDisplayAction[] {
  const actions: ToolDisplayAction[] = [];
  if (!contactName && !phoneNumber) return actions;

  switch (kind) {
    case 'call':
      actions.push({
        type: 'call',
        label: contactName ? `Call ${contactName}` : 'Place call',
        phoneNumber,
        contactName,
        lastCalledAt,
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
      });
      actions.push({
        type: 'sms',
        label: contactName ? `SMS ${contactName}` : 'Send SMS',
        phoneNumber,
        contactName,
      });
      break;

    case 'generic':
    default:
      // No tappable actions for generic tools
      break;
  }

  return actions;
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