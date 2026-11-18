/**
 * Production-Grade Bounded Ring Buffer (ARC-012, AUDIT-OBS-004).
 *
 * Implements strict memory limits and FIFO rollover:
 * - Fixed maximum item capacity (e.g., 200–500 items).
 * - Optional memory byte ceiling (prevents memory bloat per AGENTS.md Rule 4: RAM <= 1.6GB).
 * - High-performance true O(1) circular push and eviction with zero Array.shift() overhead.
 * - Thread-safe within JavaScript's single-threaded event loop.
 */

export class BoundedRingBuffer<T> {
  private readonly buffer: (T | undefined)[];
  private readonly byteSizes: number[];
  private head = 0; // Next write index
  private tail = 0; // Oldest item index
  private _count = 0;
  private totalEstimatedBytes = 0;

  constructor(
    public readonly maxCapacity: number,
    public readonly maxEstimatedBytes?: number
  ) {
    if (maxCapacity <= 0) {
      throw new Error(
        `BoundedRingBuffer maxCapacity must be greater than 0, received ${maxCapacity}`
      );
    }
    this.buffer = new Array<T | undefined>(maxCapacity);
    this.byteSizes = new Array<number>(maxCapacity).fill(0);
  }

  /**
   * Pushes a new item into the ring buffer in O(1) time.
   * If capacity or byte limit is exceeded, automatically evicts oldest elements (FIFO).
   */
  push(item: T, estimatedBytes?: number): T {
    const itemBytes =
      this.maxEstimatedBytes !== undefined && this.maxEstimatedBytes > 0
        ? (estimatedBytes ?? this.estimateItemBytes(item))
        : 0;

    // If an item alone exceeds the entire buffer byte budget, it cannot fit without
    // violating the maximum memory ceiling. Safely discard to protect memory invariant.
    if (
      this.maxEstimatedBytes !== undefined &&
      this.maxEstimatedBytes > 0 &&
      itemBytes > this.maxEstimatedBytes
    ) {
      return item;
    }

    // Evict if at capacity
    if (this._count >= this.maxCapacity) {
      this.evictOldest();
    }

    // Evict if byte limit is exceeded
    if (this.maxEstimatedBytes !== undefined && this.maxEstimatedBytes > 0) {
      while (this._count > 0 && this.totalEstimatedBytes + itemBytes > this.maxEstimatedBytes) {
        this.evictOldest();
      }
    }

    this.buffer[this.head] = item;
    this.byteSizes[this.head] = itemBytes;
    this.totalEstimatedBytes += itemBytes;

    this.head = (this.head + 1) % this.maxCapacity;
    this._count++;

    return item;
  }

  private evictOldest(): T | undefined {
    if (this._count === 0) return undefined;

    const removed = this.buffer[this.tail];
    const removedBytes = this.byteSizes[this.tail] ?? 0;

    this.buffer[this.tail] = undefined;
    this.byteSizes[this.tail] = 0;
    this.totalEstimatedBytes = Math.max(0, this.totalEstimatedBytes - removedBytes);

    this.tail = (this.tail + 1) % this.maxCapacity;
    this._count--;

    return removed;
  }

  private estimateItemBytes(item: T): number {
    if (typeof item === 'string') {
      return item.length * 2;
    }
    if (typeof item === 'number' || typeof item === 'boolean') {
      return 8;
    }
    if (item === null || item === undefined) {
      return 0;
    }
    try {
      return JSON.stringify(item).length * 2;
    } catch {
      return 128; // Fallback conservative estimate
    }
  }

  get size(): number {
    return this._count;
  }

  get currentBytes(): number {
    return this.totalEstimatedBytes;
  }

  isEmpty(): boolean {
    return this._count === 0;
  }

  isFull(): boolean {
    return this._count >= this.maxCapacity;
  }

  clear(): void {
    this.buffer.fill(undefined);
    this.byteSizes.fill(0);
    this.head = 0;
    this.tail = 0;
    this._count = 0;
    this.totalEstimatedBytes = 0;
  }

  toArray(): T[] {
    const result: T[] = new Array(this._count);
    for (let i = 0; i < this._count; i++) {
      const idx = (this.tail + i) % this.maxCapacity;
      result[i] = this.buffer[idx] as T;
    }
    return result;
  }

  slice(limit?: number): T[] {
    if (limit === undefined || limit >= this._count) {
      return this.toArray();
    }
    if (limit <= 0) return [];

    const result: T[] = new Array(limit);
    const startOffset = this._count - limit;
    for (let i = 0; i < limit; i++) {
      const idx = (this.tail + startOffset + i) % this.maxCapacity;
      result[i] = this.buffer[idx] as T;
    }
    return result;
  }

  peekLatest(): T | undefined {
    if (this._count === 0) return undefined;
    const latestIdx = (this.head - 1 + this.maxCapacity) % this.maxCapacity;
    return this.buffer[latestIdx];
  }

  peekOldest(): T | undefined {
    if (this._count === 0) return undefined;
    return this.buffer[this.tail];
  }
}
