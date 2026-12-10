export const SUB_NODE_W = 136;
export const SUB_NODE_H = 54;
export const SUB_COL_GAP = 38;
export const SUB_ROW_GAP = 14;
export const SUB_PAD_X = 16;
export const SUB_PAD_Y = 16;
export const MAX_FULL_SUBGRAPH_NODES = 15;
function addUndirectedEdge(adj, u, v) {
    const list = adj.get(u);
    if (list === undefined)
        adj.set(u, [v]);
    else
        list.push(v);
}
function buildUndirectedAdj(nodeIds, edges, links) {
    const adj = new Map();
    for (const p of [...edges, ...links]) {
        if (p.from === p.to || !nodeIds.has(p.from) || !nodeIds.has(p.to))
            continue;
        addUndirectedEdge(adj, p.from, p.to);
        addUndirectedEdge(adj, p.to, p.from);
    }
    return adj;
}
function pickAnchorId(nodes, focusId) {
    if (focusId !== undefined && nodes.some((n) => n.id === focusId))
        return focusId;
    return nodes[0].id;
}
function enqueueNeighbors(neighbors, nextDist, dist, queue, maxNodes) {
    for (const next of neighbors) {
        if (dist.has(next))
            continue;
        dist.set(next, nextDist);
        queue.push(next);
        if (dist.size >= maxNodes)
            break;
    }
}
function collectBfsSet(anchor, adj, maxNodes, maxHops) {
    const dist = new Map([[anchor, 0]]);
    const queue = [anchor];
    for (let head = 0; head < queue.length && dist.size < maxNodes; head += 1) {
        const cur = queue[head];
        const d = dist.get(cur) ?? 0;
        if (d < maxHops)
            enqueueNeighbors(adj.get(cur) ?? [], d + 1, dist, queue, maxNodes);
    }
    return dist;
}
/** BFS slice around `focusId` within `maxHops`, capped at `maxNodes`. */
export function sliceFocusWindow(nodes, edges, links, focusId, maxNodes = MAX_FULL_SUBGRAPH_NODES, maxHops = 3) {
    if (nodes.length <= maxNodes)
        return { nodes: [...nodes], windowed: false, hiddenCount: 0 };
    const anchor = pickAnchorId(nodes, focusId);
    const adj = buildUndirectedAdj(new Set(nodes.map((n) => n.id)), edges, links);
    const dist = collectBfsSet(anchor, adj, maxNodes, maxHops);
    const picked = nodes.filter((n) => dist.has(n.id));
    return { nodes: picked, windowed: true, hiddenCount: nodes.length - picked.length };
}
function buildForwardAdj(order, allPairs) {
    const out = new Map();
    for (const p of allPairs) {
        const fi = order.get(p.from);
        const ti = order.get(p.to);
        if (fi === undefined || ti === undefined || fi >= ti)
            continue;
        addUndirectedEdge(out, p.from, p.to);
    }
    return out;
}
function relaxForwardLayers(byTime, out) {
    const layer = new Map();
    for (const n of byTime)
        layer.set(n.id, 0);
    for (const n of byTime) {
        const nextL = (layer.get(n.id) ?? 0) + 1;
        for (const child of out.get(n.id) ?? []) {
            if ((layer.get(child) ?? 0) < nextL)
                layer.set(child, nextL);
        }
    }
    return layer;
}
/** Compute longest-path layers over forward edges (cycles safely ignored). */
function assignLayers(nodes, allPairs) {
    const byTime = [...nodes].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
    const order = new Map();
    byTime.forEach((n, idx) => order.set(n.id, idx));
    return relaxForwardLayers(byTime, buildForwardAdj(order, allPairs));
}
function groupByLayer(nodes, layerOf) {
    let maxL = 0;
    for (const l of layerOf.values())
        if (l > maxL)
            maxL = l;
    const cols = Array.from({ length: maxL + 1 }, () => []);
    for (const n of nodes)
        cols[layerOf.get(n.id) ?? 0].push(n);
    for (const col of cols)
        col.sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
    return cols;
}
export function computeSubgraphLayout(nodesIn, edgesIn, linksIn, focusId, maxNodes = MAX_FULL_SUBGRAPH_NODES) {
    const sliced = sliceFocusWindow(nodesIn, edgesIn, linksIn, focusId, maxNodes);
    const visibleIds = new Set(sliced.nodes.map((n) => n.id));
    const edges = edgesIn.filter((e) => visibleIds.has(e.from) && visibleIds.has(e.to));
    const manualLinks = linksIn.filter((l) => visibleIds.has(l.from) && visibleIds.has(l.to));
    const layerOf = assignLayers(sliced.nodes, [...edges, ...manualLinks]);
    const cols = groupByLayer(sliced.nodes, layerOf);
    const boxById = new Map();
    let maxRows = 1;
    cols.forEach((col, layer) => {
        if (col.length > maxRows)
            maxRows = col.length;
        col.forEach((n, row) => {
            boxById.set(n.id, {
                id: n.id,
                layer,
                row,
                x: SUB_PAD_X + layer * (SUB_NODE_W + SUB_COL_GAP),
                y: SUB_PAD_Y + row * (SUB_NODE_H + SUB_ROW_GAP),
            });
        });
    });
    const colCount = Math.max(cols.length, 1);
    return {
        nodes: sliced.nodes,
        edges,
        manualLinks,
        boxById,
        innerW: SUB_PAD_X * 2 + colCount * SUB_NODE_W + (colCount - 1) * SUB_COL_GAP,
        innerH: SUB_PAD_Y * 2 + maxRows * SUB_NODE_H + (maxRows - 1) * SUB_ROW_GAP,
        windowed: sliced.windowed,
        hiddenCount: sliced.hiddenCount,
    };
}
/** O(1) deterministic cubic Bezier path between two layered subgraph boxes. */
export function subgraphEdgePath(from, to, step = 0) {
    const forward = to.layer > from.layer;
    const sx = forward ? from.x + SUB_NODE_W : from.x;
    const sy = from.y + SUB_NODE_H / 2;
    const tx = forward ? to.x : to.x + SUB_NODE_W;
    const ty = to.y + SUB_NODE_H / 2;
    const span = Math.max(Math.abs(tx - sx) * 0.45, 24);
    const dir = forward ? 1 : -1;
    const laneArc = to.layer - from.layer > 1 && from.row === to.row ? ((step % 2 === 0 ? -1 : 1) * 18) : 0;
    const cx1 = sx + dir * span;
    const cy1 = sy + laneArc;
    const cx2 = tx - dir * span;
    const cy2 = ty + laneArc;
    return `M ${sx} ${sy} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${tx} ${ty}`;
}
/** Map a fork child's `forkMarkerSeq` to the 1-based parent turn where the fork cut sits. */
export function forkTurnOf(turnSeqs, forkMarkerSeq) {
    if (forkMarkerSeq === null || forkMarkerSeq === undefined || turnSeqs.length === 0)
        return null;
    if (forkMarkerSeq < turnSeqs[0])
        return null;
    let lo = 0;
    let hi = turnSeqs.length - 1;
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (turnSeqs[mid] <= forkMarkerSeq)
            lo = mid;
        else
            hi = mid - 1;
    }
    return lo + 1;
}
function addAmbiguousHandoffs(hits, handoffChildren, ambiguousTurns, ambiguousTargets) {
    for (const hit of hits)
        ambiguousTurns.add(hit.turn);
    for (const id of handoffChildren)
        ambiguousTargets.add(id);
}
/**
 * Build honest turn-to-successor links:
 * - Native fork children map 100% deterministically via forkMarkerSeq vs parent turnSeqs;
 * - Native handoff children map 1:1 ONLY when parent has 1 handoffHit and 1 native handoff child;
 * - Multi-to-multi handoffs and manual links stay in ambiguous sets (set highlight, no fabricated 1:1 line).
 */
export function buildTurnBridge(parentHits, parentTurnSeqs, outEdges, manualOutLinks, childForkMarkerOf) {
    const exactLinks = [];
    const ambiguousTurns = new Set();
    const ambiguousTargets = new Set();
    const handoffChildren = [];
    for (const e of outEdges) {
        const marker = childForkMarkerOf(e.to);
        const forkTurn = forkTurnOf(parentTurnSeqs, marker);
        if (forkTurn !== null)
            exactLinks.push({ turn: forkTurn, targetId: e.to, kind: 'exact-fork' });
        else if (marker == null)
            handoffChildren.push(e.to);
        else
            ambiguousTargets.add(e.to);
    }
    if (parentHits.length === 1 && handoffChildren.length === 1) {
        exactLinks.push({ turn: parentHits[0].turn, targetId: handoffChildren[0], kind: 'exact-1to1' });
    }
    else if (handoffChildren.length > 0) {
        addAmbiguousHandoffs(parentHits, handoffChildren, ambiguousTurns, ambiguousTargets);
    }
    for (const l of manualOutLinks)
        ambiguousTargets.add(l.to);
    return { exactLinks, ambiguousTurns, ambiguousTargets };
}
//# sourceMappingURL=subgraph.js.map