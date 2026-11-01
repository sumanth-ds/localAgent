const CHATML_BOUNDARY = /<\|im_(?:start|end)\|>/i;
const THINK_BLOCK = /<think\b[^>]*>[\s\S]*?<\/think\s*>/gi;
const OPEN_THINK_BLOCK = /<think\b[^>]*>[\s\S]*$/i;
const THINK_START = '<think>';
const THINK_END = '</think>';

export class ChatResponseStream {
  private pending = '';
  private inThinkBlock = false;
  private finished = false;

  push(chunk: string): string {
    if (this.finished || !chunk) return '';
    this.pending += chunk;
    let visible = '';

    while (this.pending) {
      const lowerPending = this.pending.toLowerCase();
      if (this.inThinkBlock) {
        const endIndex = lowerPending.indexOf(THINK_END);
        if (endIndex >= 0) {
          this.pending = this.pending.slice(endIndex + THINK_END.length);
          this.inThinkBlock = false;
          continue;
        }
        const prefixLength = this.trailingMarkerPrefixLength(this.pending, THINK_END);
        this.pending = prefixLength
          ? this.pending.slice(-prefixLength)
          : '';
        break;
      }

      const startIndex = lowerPending.indexOf(THINK_START);
      if (startIndex >= 0) {
        visible += this.pending.slice(0, startIndex);
        this.pending = this.pending.slice(startIndex + THINK_START.length);
        this.inThinkBlock = true;
        continue;
      }

      const prefixLength = this.trailingMarkerPrefixLength(this.pending, THINK_START);
      if (prefixLength) {
        visible += this.pending.slice(0, -prefixLength);
        this.pending = this.pending.slice(-prefixLength);
      } else {
        visible += this.pending;
        this.pending = '';
      }
      break;
    }

    return visible;
  }

  finish(): string {
    if (this.finished) return '';
    this.finished = true;
    if (this.inThinkBlock) {
      this.pending = '';
      return '';
    }
    const prefixLength = this.trailingMarkerPrefixLength(this.pending, THINK_START);
    const visible = prefixLength
      ? this.pending.slice(0, -prefixLength)
      : this.pending;
    this.pending = '';
    return visible;
  }

  private trailingMarkerPrefixLength(value: string, marker: string): number {
    const lowerValue = value.toLowerCase();
    const maxLength = Math.min(value.length, marker.length - 1);
    for (let length = maxLength; length > 0; length -= 1) {
      if (lowerValue.endsWith(marker.slice(0, length))) return length;
    }
    return 0;
  }
}

export function cleanChatResponse(response: string): string {
  const boundary = response.search(CHATML_BOUNDARY);
  const visibleResponse = boundary === -1 ? response : response.slice(0, boundary);
  return visibleResponse
    .replace(THINK_BLOCK, '')
    .replace(OPEN_THINK_BLOCK, '')
    .replace(/<\/?think\b[^>]*>/gi, '')
    .replace(/^\s*assistant\s*:?\s*/i, '')
    .trim();
}
