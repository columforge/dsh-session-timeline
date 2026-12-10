/**
 * Connected-component chain clustering, mixed timeline feed sorting, and daily
 * activity heatmap aggregation (pure functions, no React/DOM deps).
 */
import { lineageDegrees } from './lineage.js';
/** Disjoint-set find with path halving. */
function findRoot(parent, id) {
    let cur = id;
    while (true) {
        const p = parent.get(cur);
        if (p === undefined || p === cur)
            return cur;
        const gp = parent.get(p);
        if (gp !== undefined && gp !== p)
            parent.set(cur, gp);
        cur = p;
    }
}
function unionIds(parent, a, b) {
    const ra = findRoot(parent, a);
    const rb = findRoot(parent, b);
    if (ra === rb)
        return;
    if (ra < rb)
        parent.set(rb, ra);
    else
        parent.set(ra, rb);
}
function pad2(n) {
    return n < 10 ? '0' + String(n) : String(n);
}
export function dayKeyOf(ms) {
    const d = new Date(ms);
    return String(d.getFullYear()) + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function dayStartMs(ms) {
    const d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}
function filterValidEdges(list, nodeIds) {
    return list.filter((e) => e.from !== e.to && nodeIds.has(e.from) && nodeIds.has(e.to));
}
function buildUnionParent(nodes, edges, links) {
    const parent = new Map();
    for (const n of nodes)
        parent.set(n.id, n.id);
    for (const e of edges)
        unionIds(parent, e.from, e.to);
    for (const l of links)
        unionIds(parent, l.from, l.to);
    return parent;
}
function groupNodesByComponent(nodes, parent) {
    const groups = new Map();
    for (const n of nodes) {
        const root = findRoot(parent, n.id);
        const list = groups.get(root);
        if (list === undefined)
            groups.set(root, [n]);
        else
            list.push(n);
    }
    return groups;
}
function distributeEdges(list, rootOf) {
    const out = new Map();
    for (const e of list) {
        const root = rootOf(e.from);
        const arr = out.get(root);
        if (arr === undefined)
            out.set(root, [e]);
        else
            arr.push(e);
    }
    return out;
}
function sortByCreatedAsc(list) {
    return [...list].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
}
function nodeTime(n, sortBy) {
    return sortBy === 'createdAt' ? n.createdAt : n.lastAt;
}
function isAwaitParent(n, deg) {
    return n.handoffFirst === true && (deg?.in ?? 0) === 0;
}
function isAwaitChild(n, deg) {
    return n.handoffUsed === true && (deg?.out ?? 0) === 0;
}
function collectGroupStats(ordered, sortBy, degrees) {
    let tail = ordered[0];
    let earliestAt = Infinity;
    let latestAt = -Infinity;
    let awaitParent = false;
    let awaitChild = false;
    let branchCount = 0;
    for (const n of ordered) {
        const t = nodeTime(n, sortBy);
        if (t < earliestAt)
            earliestAt = t;
        if (t > latestAt)
            latestAt = t;
        if (n.lastAt >= tail.lastAt)
            tail = n;
        const deg = degrees.get(n.id);
        if (isAwaitParent(n, deg))
            awaitParent = true;
        if (isAwaitChild(n, deg))
            awaitChild = true;
        if ((deg?.out ?? 0) >= 2)
            branchCount += 1;
    }
    return { tail, earliestAt, latestAt, awaitParent, awaitChild, branchCount };
}
function buildGroup(compNodes, compEdges, compLinks, sortBy, degrees) {
    const ordered = sortByCreatedAsc(compNodes);
    const head = ordered[0];
    const stats = collectGroupStats(ordered, sortBy, degrees);
    return {
        id: head.id,
        nodes: ordered,
        edges: compEdges,
        manualLinks: compLinks,
        isChain: ordered.length >= 2,
        head,
        ...stats,
    };
}
function touchDayEntry(byDay, ms) {
    const key = dayKeyOf(ms);
    let entry = byDay.get(key);
    if (entry === undefined) {
        entry = { startMs: dayStartMs(ms), count: 0, chains: new Set(), bucketCounts: new Map() };
        byDay.set(key, entry);
    }
    return entry;
}
function accumulateDays(nodes, chainOfNode, chainById, sortBy) {
    const byDay = new Map();
    for (const n of nodes) {
        const entry = touchDayEntry(byDay, nodeTime(n, sortBy));
        entry.count += 1;
        entry.bucketCounts.set(n.bucket, (entry.bucketCounts.get(n.bucket) ?? 0) + 1);
        const cid = chainOfNode.get(n.id);
        if (cid !== undefined && chainById.get(cid)?.isChain === true)
            entry.chains.add(cid);
    }
    return [...byDay.entries()].sort((a, b) => a[1].startMs - b[1].startMs);
}
function sortedDayBuckets(counts) {
    return [...counts.entries()]
        .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
        .map(([bucket, count]) => ({ bucket, count }));
}
function maxDayCount(entries) {
    let maxCount = 0;
    for (const [, v] of entries)
        if (v.count > maxCount)
            maxCount = v.count;
    return maxCount;
}
/** Aggregate daily session counts for the top heatmap scrubber. */
export function buildDayHeatmap(nodes, chainOfNode, chainById, sortBy) {
    const sorted = accumulateDays(nodes, chainOfNode, chainById, sortBy);
    const maxCount = maxDayCount(sorted);
    return sorted.map(([dateKey, v]) => ({
        dateKey,
        startMs: v.startMs,
        count: v.count,
        chainCount: v.chains.size,
        intensity: maxCount > 0 ? v.count / maxCount : 0,
        buckets: sortedDayBuckets(v.bucketCounts),
    }));
}
function compareFeedItems(a, b, newestFirst) {
    const cmp = newestFirst ? b.latestAt - a.latestAt : a.earliestAt - b.earliestAt;
    return cmp !== 0 ? cmp : (a.id < b.id ? -1 : 1);
}
/** Cluster sessions into connected components (chains vs standalone) and sort the mixed feed. */
export function buildChainFeed(nodes, edgesIn, linksIn, sortBy = 'lastAt', newestFirst = true) {
    const nodeIds = new Set(nodes.map((n) => n.id));
    const edges = filterValidEdges(edgesIn, nodeIds);
    const links = filterValidEdges(linksIn, nodeIds);
    const parent = buildUnionParent(nodes, edges, links);
    const degrees = lineageDegrees(edges, links);
    const groups = groupNodesByComponent(nodes, parent);
    const edgeByRoot = distributeEdges(edges, (id) => findRoot(parent, id));
    const linkByRoot = distributeEdges(links, (id) => findRoot(parent, id));
    const items = [];
    const chainById = new Map();
    const chainOfNode = new Map();
    for (const [root, compNodes] of groups) {
        const group = buildGroup(compNodes, edgeByRoot.get(root) ?? [], linkByRoot.get(root) ?? [], sortBy, degrees);
        items.push(group);
        chainById.set(group.id, group);
        for (const n of compNodes)
            chainOfNode.set(n.id, group.id);
    }
    items.sort((a, b) => compareFeedItems(a, b, newestFirst));
    return {
        items,
        chainById,
        chainOfNode,
        heatmap: buildDayHeatmap(nodes, chainOfNode, chainById, sortBy),
    };
}
//# sourceMappingURL=chains.js.map