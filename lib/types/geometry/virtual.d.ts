/**
 * Variable-height virtual scroll slice calculation & deterministic workspace accent
 * colors (pure functions, no React/DOM deps).
 */
export interface VirtualSlice {
    start: number;
    end: number;
    topPad: number;
    bottomPad: number;
    totalH: number;
}
/** Deterministic accent color for a workspace bucket (3px indicator bar in global view). */
export declare function bucketAccent(bucket: string): string;
/** Assign a guaranteed-unique deterministic color to every workspace bucket in a set. */
export declare function buildBucketColorMap(buckets: readonly string[]): Map<string, string>;
/** Sum of item heights before `index` (clamped to `[0, heights.length]`). */
export declare function offsetOfIndex(heights: readonly number[], index: number): number;
/**
 * Compute visible [start, end) range and top/bottom spacer heights for a variable-height list.
 * `overscan` extends the rendered window above and below the viewport to reduce scroll flicker.
 */
export declare function computeVirtualSlice(heights: readonly number[], scrollTop: number, viewportH: number, overscan?: number): VirtualSlice;
