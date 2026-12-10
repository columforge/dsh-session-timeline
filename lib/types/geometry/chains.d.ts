/**
 * Connected-component chain clustering, mixed timeline feed sorting, and daily
 * activity heatmap aggregation (pure functions, no React/DOM deps).
 */
import { type LineageEdge, type LineageLink } from './lineage.js';
export interface ChainNode {
    id: string;
    createdAt: number;
    lastAt: number;
    bucket: string;
    handoffFirst?: boolean;
    handoffUsed?: boolean;
}
export interface ChainGroup<T extends ChainNode = ChainNode> {
    id: string;
    nodes: T[];
    edges: LineageEdge[];
    manualLinks: LineageLink[];
    isChain: boolean;
    head: T;
    tail: T;
    earliestAt: number;
    latestAt: number;
    awaitParent: boolean;
    awaitChild: boolean;
    branchCount: number;
}
export interface DayBucket {
    dateKey: string;
    startMs: number;
    count: number;
    chainCount: number;
    /** Normalized intensity in 0..1 (0 when count === 0). */
    intensity: number;
    /** Per-workspace session counts for this day (sorted by bucket for stable stacked coloring). */
    buckets: {
        bucket: string;
        count: number;
    }[];
}
export interface ChainFeed<T extends ChainNode = ChainNode> {
    items: ChainGroup<T>[];
    chainById: Map<string, ChainGroup<T>>;
    chainOfNode: Map<string, string>;
    heatmap: DayBucket[];
}
export declare function dayKeyOf(ms: number): string;
/** Aggregate daily session counts for the top heatmap scrubber. */
export declare function buildDayHeatmap<T extends ChainNode>(nodes: readonly T[], chainOfNode: Map<string, string>, chainById: Map<string, ChainGroup<T>>, sortBy: 'createdAt' | 'lastAt'): DayBucket[];
/** Cluster sessions into connected components (chains vs standalone) and sort the mixed feed. */
export declare function buildChainFeed<T extends ChainNode>(nodes: readonly T[], edgesIn: readonly LineageEdge[], linksIn: readonly LineageLink[], sortBy?: 'createdAt' | 'lastAt', newestFirst?: boolean): ChainFeed<T>;
