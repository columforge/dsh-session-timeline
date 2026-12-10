/**
 * Compact layered DAG layout, O(1) Bezier edge routing, focus-window slicing,
 * and honest turn-to-successor bridge computation (pure functions, no React/DOM deps).
 */
import type { LineageEdge, LineageLink } from './lineage.js';
export declare const SUB_NODE_W = 136;
export declare const SUB_NODE_H = 54;
export declare const SUB_COL_GAP = 38;
export declare const SUB_ROW_GAP = 14;
export declare const SUB_PAD_X = 16;
export declare const SUB_PAD_Y = 16;
export declare const MAX_FULL_SUBGRAPH_NODES = 15;
export interface SubgraphNode {
    id: string;
    createdAt: number;
    forkMarkerSeq?: number | null;
    handoffHits?: readonly {
        seq: number;
        at: number;
        turn: number;
    }[];
}
export interface NodeBox {
    id: string;
    layer: number;
    row: number;
    x: number;
    y: number;
}
export interface SubgraphLayout<T extends SubgraphNode = SubgraphNode> {
    nodes: T[];
    edges: LineageEdge[];
    manualLinks: LineageLink[];
    boxById: Map<string, NodeBox>;
    innerW: number;
    innerH: number;
    windowed: boolean;
    hiddenCount: number;
}
/** BFS slice around `focusId` within `maxHops`, capped at `maxNodes`. */
export declare function sliceFocusWindow<T extends SubgraphNode>(nodes: readonly T[], edges: readonly LineageEdge[], links: readonly LineageLink[], focusId: string | undefined, maxNodes?: number, maxHops?: number): {
    nodes: T[];
    windowed: boolean;
    hiddenCount: number;
};
export declare function computeSubgraphLayout<T extends SubgraphNode>(nodesIn: readonly T[], edgesIn: readonly LineageEdge[], linksIn: readonly LineageLink[], focusId?: string, maxNodes?: number): SubgraphLayout<T>;
/** O(1) deterministic cubic Bezier path between two layered subgraph boxes. */
export declare function subgraphEdgePath(from: NodeBox, to: NodeBox, step?: number): string;
export interface ExactBridgeLink {
    turn: number;
    targetId: string;
    kind: 'exact-fork' | 'exact-1to1';
}
export interface TurnBridge {
    exactLinks: ExactBridgeLink[];
    ambiguousTurns: Set<number>;
    ambiguousTargets: Set<string>;
}
/** Map a fork child's `forkMarkerSeq` to the 1-based parent turn where the fork cut sits. */
export declare function forkTurnOf(turnSeqs: readonly number[], forkMarkerSeq: number | null | undefined): number | null;
/**
 * Build honest turn-to-successor links:
 * - Native fork children map 100% deterministically via forkMarkerSeq vs parent turnSeqs;
 * - Native handoff children map 1:1 ONLY when parent has 1 handoffHit and 1 native handoff child;
 * - Multi-to-multi handoffs and manual links stay in ambiguous sets (set highlight, no fabricated 1:1 line).
 */
export declare function buildTurnBridge(parentHits: readonly {
    turn: number;
}[], parentTurnSeqs: readonly number[], outEdges: readonly {
    to: string;
}[], manualOutLinks: readonly {
    to: string;
}[], childForkMarkerOf: (id: string) => number | null | undefined): TurnBridge;
