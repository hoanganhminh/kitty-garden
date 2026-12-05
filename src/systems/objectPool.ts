export interface ObjectPoolStats {
  active: number;
  idle: number;
  peakActive: number;
  created: number;
  reused: number;
}

/**
 * Lightweight, allocation-free generic object pool for particles, floating text,
 * ripples, and transient scene objects. Pure TypeScript with zero Phaser imports.
 */
export class ObjectPool<T> {
  private readonly factory: () => T;
  private readonly reset?: (item: T) => void;
  private readonly maxIdle: number;
  private readonly idle: T[] = [];
  private readonly idleSet = new Set<T>();
  private activeCount = 0;
  private peakActive = 0;
  private createdCount = 0;
  private reusedCount = 0;

  constructor(factory: () => T, reset?: (item: T) => void, maxIdle = 256) {
    this.factory = factory;
    this.reset = reset;
    if (maxIdle === Number.POSITIVE_INFINITY) {
      this.maxIdle = Number.POSITIVE_INFINITY;
    } else if (Number.isFinite(maxIdle)) {
      this.maxIdle = Math.max(0, Math.floor(maxIdle));
    } else {
      this.maxIdle = 256;
    }
  }

  /**
   * Acquires an idle item from the pool or creates a new one via `factory`.
   */
  acquire(): T {
    let item: T;
    if (this.idle.length > 0) {
      item = this.idle.pop() as T;
      this.idleSet.delete(item);
      this.reusedCount += 1;
    } else {
      item = this.factory();
      this.createdCount += 1;
    }
    this.activeCount += 1;
    if (this.activeCount > this.peakActive) {
      this.peakActive = this.activeCount;
    }
    return item;
  }

  /**
   * Returns an item to the idle pool (running `reset` if supplied).
   * Safely ignores duplicate releases of an item already sitting idle.
   */
  release(item: T): void {
    if (this.idleSet.has(item)) return;
    if (this.reset) {
      this.reset(item);
    }
    if (this.activeCount > 0) {
      this.activeCount -= 1;
    }
    if (this.idle.length < this.maxIdle) {
      this.idle.push(item);
      this.idleSet.add(item);
    }
  }

  /**
   * Releases all items in `activeItems` back into the pool and empties the array.
   */
  releaseAll(activeItems: T[]): void {
    for (let i = activeItems.length - 1; i >= 0; i--) {
      this.release(activeItems[i]);
    }
    activeItems.length = 0;
  }

  /**
   * Pre-allocates up to `count` idle items (bounded by remaining `maxIdle` capacity).
   */
  prewarm(count: number): void {
    if (!Number.isFinite(count) || count <= 0) return;
    const room =
      this.maxIdle === Number.POSITIVE_INFINITY
        ? Math.floor(count)
        : Math.max(0, this.maxIdle - this.idle.length);
    const toCreate = Math.min(Math.floor(count), room);
    for (let i = 0; i < toCreate; i++) {
      const item = this.factory();
      this.createdCount += 1;
      if (this.reset) {
        this.reset(item);
      }
      this.idle.push(item);
      this.idleSet.add(item);
    }
  }

  /**
   * Returns a snapshot of pool lifetime & current occupancy counters.
   */
  getStats(): ObjectPoolStats {
    return {
      active: this.activeCount,
      idle: this.idle.length,
      peakActive: this.peakActive,
      created: this.createdCount,
      reused: this.reusedCount,
    };
  }

  /**
   * Drops all idle references and resets pool occupancy & lifetime metrics.
   */
  clear(): void {
    this.idle.length = 0;
    this.idleSet.clear();
    this.activeCount = 0;
    this.peakActive = 0;
    this.createdCount = 0;
    this.reusedCount = 0;
  }
}
