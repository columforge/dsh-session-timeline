window.__ModuleLoader__.load({
	id: "@columforge/session-timeline",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		//#region src/geometry/lineage.ts
		/** Merged degrees: native and manual edges count equally (computed once; shared by badge/frame criteria/details). */
		function lineageDegrees(edges, links) {
			const m = /* @__PURE__ */ new Map();
			const touch = (id) => {
				let d = m.get(id);
				if (d === void 0) {
					d = {
						in: 0,
						out: 0,
						nativeIn: 0,
						manualIn: 0,
						nativeOut: 0,
						manualOut: 0
					};
					m.set(id, d);
				}
				return d;
			};
			for (const e of edges) {
				const f = touch(e.from);
				const t = touch(e.to);
				f.out += 1;
				f.nativeOut += 1;
				t.in += 1;
				t.nativeIn += 1;
			}
			for (const l of links) {
				const f = touch(l.from);
				const t = touch(l.to);
				f.out += 1;
				f.manualOut += 1;
				t.in += 1;
				t.manualIn += 1;
			}
			return m;
		}
		/** Display kind of a link: merged out-degree ≥ 2 = branch (fan-out, purple solid);
		*  an edge into a fork child is also branch — a fork is a fork regardless of
		*  fan-out (DSH fork children carry an own inherited end-seed marker, and their
		*  header.isSeeded does NOT mean a handoff seed); else handoff (chained, blue solid).
		*  The host's edges[].kind keeps the native criterion (fork child or native child count);
		*  display kind is derived here — when the parent also has a manual successor,
		*  a native single-child non-fork edge displays as a branch (result of merged chain
		*  semantics). */
		function displayKind(edge, degrees, isForkChild = () => false) {
			if (isForkChild(edge.to)) return "branch";
			return (degrees.get(edge.from)?.out ?? 0) >= 2 ? "branch" : "handoff";
		}
		//#endregion
		//#region src/geometry/chains.ts
		/**
		* Connected-component chain clustering, mixed timeline feed sorting, and daily
		* activity heatmap aggregation (pure functions, no React/DOM deps).
		*/
		/** Disjoint-set find with path halving. */
		function findRoot(parent, id) {
			let cur = id;
			while (true) {
				const p = parent.get(cur);
				if (p === void 0 || p === cur) return cur;
				const gp = parent.get(p);
				if (gp !== void 0 && gp !== p) parent.set(cur, gp);
				cur = p;
			}
		}
		function unionIds(parent, a, b) {
			const ra = findRoot(parent, a);
			const rb = findRoot(parent, b);
			if (ra === rb) return;
			if (ra < rb) parent.set(rb, ra);
			else parent.set(ra, rb);
		}
		function pad2$1(n) {
			return n < 10 ? "0" + String(n) : String(n);
		}
		function dayKeyOf(ms) {
			const d = new Date(ms);
			return String(d.getFullYear()) + "-" + pad2$1(d.getMonth() + 1) + "-" + pad2$1(d.getDate());
		}
		function dayStartMs(ms) {
			const d = new Date(ms);
			return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
		}
		function filterValidEdges(list, nodeIds) {
			return list.filter((e) => e.from !== e.to && nodeIds.has(e.from) && nodeIds.has(e.to));
		}
		function buildUnionParent(nodes, edges, links) {
			const parent = /* @__PURE__ */ new Map();
			for (const n of nodes) parent.set(n.id, n.id);
			for (const e of edges) unionIds(parent, e.from, e.to);
			for (const l of links) unionIds(parent, l.from, l.to);
			return parent;
		}
		function groupNodesByComponent(nodes, parent) {
			const groups = /* @__PURE__ */ new Map();
			for (const n of nodes) {
				const root = findRoot(parent, n.id);
				const list = groups.get(root);
				if (list === void 0) groups.set(root, [n]);
				else list.push(n);
			}
			return groups;
		}
		function distributeEdges(list, rootOf) {
			const out = /* @__PURE__ */ new Map();
			for (const e of list) {
				const root = rootOf(e.from);
				const arr = out.get(root);
				if (arr === void 0) out.set(root, [e]);
				else arr.push(e);
			}
			return out;
		}
		function sortByCreatedAsc(list) {
			return [...list].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
		}
		function nodeTime(n, sortBy) {
			return sortBy === "createdAt" ? n.createdAt : n.lastAt;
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
				if (t < earliestAt) earliestAt = t;
				if (t > latestAt) latestAt = t;
				if (n.lastAt >= tail.lastAt) tail = n;
				const deg = degrees.get(n.id);
				if (isAwaitParent(n, deg)) awaitParent = true;
				if (isAwaitChild(n, deg)) awaitChild = true;
				if ((deg?.out ?? 0) >= 2) branchCount += 1;
			}
			return {
				tail,
				earliestAt,
				latestAt,
				awaitParent,
				awaitChild,
				branchCount
			};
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
				...stats
			};
		}
		function touchDayEntry(byDay, ms) {
			const key = dayKeyOf(ms);
			let entry = byDay.get(key);
			if (entry === void 0) {
				entry = {
					startMs: dayStartMs(ms),
					count: 0,
					chains: /* @__PURE__ */ new Set(),
					bucketCounts: /* @__PURE__ */ new Map()
				};
				byDay.set(key, entry);
			}
			return entry;
		}
		function accumulateDays(nodes, chainOfNode, chainById, sortBy) {
			const byDay = /* @__PURE__ */ new Map();
			for (const n of nodes) {
				const entry = touchDayEntry(byDay, nodeTime(n, sortBy));
				entry.count += 1;
				entry.bucketCounts.set(n.bucket, (entry.bucketCounts.get(n.bucket) ?? 0) + 1);
				const cid = chainOfNode.get(n.id);
				if (cid !== void 0 && chainById.get(cid)?.isChain === true) entry.chains.add(cid);
			}
			return [...byDay.entries()].sort((a, b) => a[1].startMs - b[1].startMs);
		}
		function sortedDayBuckets(counts) {
			return [...counts.entries()].sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0).map(([bucket, count]) => ({
				bucket,
				count
			}));
		}
		function maxDayCount(entries) {
			let maxCount = 0;
			for (const [, v] of entries) if (v.count > maxCount) maxCount = v.count;
			return maxCount;
		}
		/** Aggregate daily session counts for the top heatmap scrubber. */
		function buildDayHeatmap(nodes, chainOfNode, chainById, sortBy) {
			const sorted = accumulateDays(nodes, chainOfNode, chainById, sortBy);
			const maxCount = maxDayCount(sorted);
			return sorted.map(([dateKey, v]) => ({
				dateKey,
				startMs: v.startMs,
				count: v.count,
				chainCount: v.chains.size,
				intensity: maxCount > 0 ? v.count / maxCount : 0,
				buckets: sortedDayBuckets(v.bucketCounts)
			}));
		}
		function compareFeedItems(a, b, newestFirst) {
			const cmp = newestFirst ? b.latestAt - a.latestAt : a.earliestAt - b.earliestAt;
			return cmp !== 0 ? cmp : a.id < b.id ? -1 : 1;
		}
		/** Cluster sessions into connected components (chains vs standalone) and sort the mixed feed. */
		function buildChainFeed(nodes, edgesIn, linksIn, sortBy = "lastAt", newestFirst = true) {
			const nodeIds = new Set(nodes.map((n) => n.id));
			const edges = filterValidEdges(edgesIn, nodeIds);
			const links = filterValidEdges(linksIn, nodeIds);
			const parent = buildUnionParent(nodes, edges, links);
			const degrees = lineageDegrees(edges, links);
			const groups = groupNodesByComponent(nodes, parent);
			const edgeByRoot = distributeEdges(edges, (id) => findRoot(parent, id));
			const linkByRoot = distributeEdges(links, (id) => findRoot(parent, id));
			const items = [];
			const chainById = /* @__PURE__ */ new Map();
			const chainOfNode = /* @__PURE__ */ new Map();
			for (const [root, compNodes] of groups) {
				const group = buildGroup(compNodes, edgeByRoot.get(root) ?? [], linkByRoot.get(root) ?? [], sortBy, degrees);
				items.push(group);
				chainById.set(group.id, group);
				for (const n of compNodes) chainOfNode.set(n.id, group.id);
			}
			items.sort((a, b) => compareFeedItems(a, b, newestFirst));
			return {
				items,
				chainById,
				chainOfNode,
				heatmap: buildDayHeatmap(nodes, chainOfNode, chainById, sortBy)
			};
		}
		function addUndirectedEdge(adj, u, v) {
			const list = adj.get(u);
			if (list === void 0) adj.set(u, [v]);
			else list.push(v);
		}
		function buildUndirectedAdj(nodeIds, edges, links) {
			const adj = /* @__PURE__ */ new Map();
			for (const p of [...edges, ...links]) {
				if (p.from === p.to || !nodeIds.has(p.from) || !nodeIds.has(p.to)) continue;
				addUndirectedEdge(adj, p.from, p.to);
				addUndirectedEdge(adj, p.to, p.from);
			}
			return adj;
		}
		function pickAnchorId(nodes, focusId) {
			if (focusId !== void 0 && nodes.some((n) => n.id === focusId)) return focusId;
			return nodes[0].id;
		}
		function enqueueNeighbors(neighbors, nextDist, dist, queue, maxNodes) {
			for (const next of neighbors) {
				if (dist.has(next)) continue;
				dist.set(next, nextDist);
				queue.push(next);
				if (dist.size >= maxNodes) break;
			}
		}
		function collectBfsSet(anchor, adj, maxNodes, maxHops) {
			const dist = new Map([[anchor, 0]]);
			const queue = [anchor];
			for (let head = 0; head < queue.length && dist.size < maxNodes; head += 1) {
				const cur = queue[head];
				const d = dist.get(cur) ?? 0;
				if (d < maxHops) enqueueNeighbors(adj.get(cur) ?? [], d + 1, dist, queue, maxNodes);
			}
			return dist;
		}
		/** BFS slice around `focusId` within `maxHops`, capped at `maxNodes`. */
		function sliceFocusWindow(nodes, edges, links, focusId, maxNodes = 15, maxHops = 3) {
			if (nodes.length <= maxNodes) return {
				nodes: [...nodes],
				windowed: false,
				hiddenCount: 0
			};
			const dist = collectBfsSet(pickAnchorId(nodes, focusId), buildUndirectedAdj(new Set(nodes.map((n) => n.id)), edges, links), maxNodes, maxHops);
			const picked = nodes.filter((n) => dist.has(n.id));
			return {
				nodes: picked,
				windowed: true,
				hiddenCount: nodes.length - picked.length
			};
		}
		function buildForwardAdj(order, allPairs) {
			const out = /* @__PURE__ */ new Map();
			for (const p of allPairs) {
				const fi = order.get(p.from);
				const ti = order.get(p.to);
				if (fi === void 0 || ti === void 0 || fi >= ti) continue;
				addUndirectedEdge(out, p.from, p.to);
			}
			return out;
		}
		function relaxForwardLayers(byTime, out) {
			const layer = /* @__PURE__ */ new Map();
			for (const n of byTime) layer.set(n.id, 0);
			for (const n of byTime) {
				const nextL = (layer.get(n.id) ?? 0) + 1;
				for (const child of out.get(n.id) ?? []) if ((layer.get(child) ?? 0) < nextL) layer.set(child, nextL);
			}
			return layer;
		}
		/** Compute longest-path layers over forward edges (cycles safely ignored). */
		function assignLayers(nodes, allPairs) {
			const byTime = [...nodes].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
			const order = /* @__PURE__ */ new Map();
			byTime.forEach((n, idx) => order.set(n.id, idx));
			return relaxForwardLayers(byTime, buildForwardAdj(order, allPairs));
		}
		function groupByLayer(nodes, layerOf) {
			let maxL = 0;
			for (const l of layerOf.values()) if (l > maxL) maxL = l;
			const cols = Array.from({ length: maxL + 1 }, () => []);
			for (const n of nodes) cols[layerOf.get(n.id) ?? 0].push(n);
			for (const col of cols) col.sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
			return cols;
		}
		function computeSubgraphLayout(nodesIn, edgesIn, linksIn, focusId, maxNodes = 15) {
			const sliced = sliceFocusWindow(nodesIn, edgesIn, linksIn, focusId, maxNodes);
			const visibleIds = new Set(sliced.nodes.map((n) => n.id));
			const edges = edgesIn.filter((e) => visibleIds.has(e.from) && visibleIds.has(e.to));
			const manualLinks = linksIn.filter((l) => visibleIds.has(l.from) && visibleIds.has(l.to));
			const layerOf = assignLayers(sliced.nodes, [...edges, ...manualLinks]);
			const cols = groupByLayer(sliced.nodes, layerOf);
			const boxById = /* @__PURE__ */ new Map();
			let maxRows = 1;
			cols.forEach((col, layer) => {
				if (col.length > maxRows) maxRows = col.length;
				col.forEach((n, row) => {
					boxById.set(n.id, {
						id: n.id,
						layer,
						row,
						x: 16 + layer * 174,
						y: 16 + row * 68
					});
				});
			});
			const colCount = Math.max(cols.length, 1);
			return {
				nodes: sliced.nodes,
				edges,
				manualLinks,
				boxById,
				innerW: 32 + colCount * 136 + (colCount - 1) * 38,
				innerH: 32 + maxRows * 54 + (maxRows - 1) * 14,
				windowed: sliced.windowed,
				hiddenCount: sliced.hiddenCount
			};
		}
		/** O(1) deterministic cubic Bezier path between two layered subgraph boxes. */
		function subgraphEdgePath(from, to, step = 0) {
			const forward = to.layer > from.layer;
			const sx = forward ? from.x + 136 : from.x;
			const sy = from.y + 54 / 2;
			const tx = forward ? to.x : to.x + 136;
			const ty = to.y + 54 / 2;
			const span = Math.max(Math.abs(tx - sx) * .45, 24);
			const dir = forward ? 1 : -1;
			const laneArc = to.layer - from.layer > 1 && from.row === to.row ? (step % 2 === 0 ? -1 : 1) * 18 : 0;
			return `M ${sx} ${sy} C ${sx + dir * span} ${sy + laneArc}, ${tx - dir * span} ${ty + laneArc}, ${tx} ${ty}`;
		}
		/** Map a fork child's `forkMarkerSeq` to the 1-based parent turn where the fork cut sits. */
		function forkTurnOf(turnSeqs, forkMarkerSeq) {
			if (forkMarkerSeq === null || forkMarkerSeq === void 0 || turnSeqs.length === 0) return null;
			if (forkMarkerSeq < turnSeqs[0]) return null;
			let lo = 0;
			let hi = turnSeqs.length - 1;
			while (lo < hi) {
				const mid = lo + hi + 1 >> 1;
				if (turnSeqs[mid] <= forkMarkerSeq) lo = mid;
				else hi = mid - 1;
			}
			return lo + 1;
		}
		function addAmbiguousHandoffs(hits, handoffChildren, ambiguousTurns, ambiguousTargets) {
			for (const hit of hits) ambiguousTurns.add(hit.turn);
			for (const id of handoffChildren) ambiguousTargets.add(id);
		}
		/**
		* Build honest turn-to-successor links:
		* - Native fork children map 100% deterministically via forkMarkerSeq vs parent turnSeqs;
		* - Native handoff children map 1:1 ONLY when parent has 1 handoffHit and 1 native handoff child;
		* - Multi-to-multi handoffs and manual links stay in ambiguous sets (set highlight, no fabricated 1:1 line).
		*/
		function buildTurnBridge(parentHits, parentTurnSeqs, outEdges, manualOutLinks, childForkMarkerOf) {
			const exactLinks = [];
			const ambiguousTurns = /* @__PURE__ */ new Set();
			const ambiguousTargets = /* @__PURE__ */ new Set();
			const handoffChildren = [];
			for (const e of outEdges) {
				const marker = childForkMarkerOf(e.to);
				const forkTurn = forkTurnOf(parentTurnSeqs, marker);
				if (forkTurn !== null) exactLinks.push({
					turn: forkTurn,
					targetId: e.to,
					kind: "exact-fork"
				});
				else if (marker == null) handoffChildren.push(e.to);
				else ambiguousTargets.add(e.to);
			}
			if (parentHits.length === 1 && handoffChildren.length === 1) exactLinks.push({
				turn: parentHits[0].turn,
				targetId: handoffChildren[0],
				kind: "exact-1to1"
			});
			else if (handoffChildren.length > 0) addAmbiguousHandoffs(parentHits, handoffChildren, ambiguousTurns, ambiguousTargets);
			for (const l of manualOutLinks) ambiguousTargets.add(l.to);
			return {
				exactLinks,
				ambiguousTurns,
				ambiguousTargets
			};
		}
		//#endregion
		//#region src/geometry/virtual.ts
		const BUCKET_ACCENTS = [
			"#2563eb",
			"#059669",
			"#d97706",
			"#7c3aed",
			"#db2777",
			"#0891b2"
		];
		/** Deterministic accent color for a workspace bucket (3px indicator bar in global view). */
		function bucketAccent(bucket) {
			let hash = 2166136261;
			for (let i = 0; i < bucket.length; i += 1) {
				hash ^= bucket.charCodeAt(i);
				hash = Math.imul(hash, 16777619);
			}
			return BUCKET_ACCENTS[(hash >>> 0) % BUCKET_ACCENTS.length];
		}
		const UNIQUE_BUCKET_PALETTE = [
			"#3b82f6",
			"#10b981",
			"#f59e0b",
			"#8b5cf6",
			"#ec4899",
			"#06b6d4",
			"#ef4444",
			"#84cc16",
			"#f97316",
			"#14b8a6",
			"#a855f7",
			"#eab308"
		];
		function overflowBucketColor(index) {
			return `hsl(${Math.round((index * 137.508 + 23) % 360)}, ${68 + index % 3 * 7}%, ${52 + index % 2 * 8}%)`;
		}
		/** Assign a guaranteed-unique deterministic color to every workspace bucket in a set. */
		function buildBucketColorMap(buckets) {
			const unique = [...new Set(buckets)].sort();
			const out = /* @__PURE__ */ new Map();
			for (let i = 0; i < unique.length; i += 1) {
				const color = i < UNIQUE_BUCKET_PALETTE.length ? UNIQUE_BUCKET_PALETTE[i] : overflowBucketColor(i - UNIQUE_BUCKET_PALETTE.length);
				out.set(unique[i], color);
			}
			return out;
		}
		function prefixOffsets(heights) {
			const offsets = new Array(heights.length + 1);
			offsets[0] = 0;
			for (let i = 0; i < heights.length; i += 1) offsets[i + 1] = offsets[i] + Math.max(0, heights[i]);
			return offsets;
		}
		function lowerBoundOffset(offsets, targetY) {
			let lo = 0;
			let hi = offsets.length - 1;
			while (lo < hi) {
				const mid = lo + hi + 1 >> 1;
				if (offsets[mid] <= targetY) lo = mid;
				else hi = mid - 1;
			}
			return lo;
		}
		/** Sum of item heights before `index` (clamped to `[0, heights.length]`). */
		function offsetOfIndex(heights, index) {
			const limit = Math.max(0, Math.min(heights.length, index));
			let y = 0;
			for (let i = 0; i < limit; i += 1) y += Math.max(0, heights[i]);
			return y;
		}
		/**
		* Compute visible [start, end) range and top/bottom spacer heights for a variable-height list.
		* `overscan` extends the rendered window above and below the viewport to reduce scroll flicker.
		*/
		function computeVirtualSlice(heights, scrollTop, viewportH, overscan = 160) {
			if (heights.length === 0) return {
				start: 0,
				end: 0,
				topPad: 0,
				bottomPad: 0,
				totalH: 0
			};
			const offsets = prefixOffsets(heights);
			const totalH = offsets[heights.length];
			const minY = Math.max(0, scrollTop - Math.max(0, overscan));
			const maxY = Math.min(totalH, Math.max(minY, scrollTop + Math.max(0, viewportH) + Math.max(0, overscan)));
			if (minY >= totalH) return {
				start: heights.length,
				end: heights.length,
				topPad: totalH,
				bottomPad: 0,
				totalH
			};
			const start = Math.min(heights.length - 1, lowerBoundOffset(offsets, minY));
			let end = Math.max(start + 1, lowerBoundOffset(offsets, maxY));
			if (end < heights.length && offsets[end] < maxY) end += 1;
			const topPad = offsets[start];
			const bottomPad = Math.max(0, totalH - offsets[end]);
			return {
				start,
				end,
				topPad,
				bottomPad,
				totalH
			};
		}
		//#endregion
		//#region src/geometry/tokens.ts
		const LIGHT_PALETTE = {
			surface: "#ffffff",
			branch: "#6d28d9",
			manual: "#b45309",
			awaitParent: "#6d28d9",
			awaitChild: "#b45309"
		};
		const DARK_PALETTE = {
			surface: "#1a1c20",
			branch: "#a78bfa",
			manual: "#f59e0b",
			awaitParent: "#a78bfa",
			awaitChild: "#fbbf24"
		};
		//#endregion
		//#region src/client/shared.ts
		/**
		* Shared client constants, types, primitives bindings, and formatting/DOM helpers
		* shared between the Macro Feed (index.ts) and Micro Subgraph View (micro-view.ts).
		*/
		const React = require("react");
		const h = React.createElement;
		const P = require("@deepseek-ai/dsh-client-ui-primitives");
		/** Outline clock icon matching DSH's native SessionScheduleMark (IconClockOutlineRegular + SVG fallback). */
		function ClockIcon(props) {
			const icon = P.IconClockOutlineRegular !== void 0 ? h(P.IconClockOutlineRegular, { size: 14 }) : h("svg", {
				width: 14,
				height: 14,
				viewBox: "0 0 16 16",
				fill: "none",
				"aria-hidden": "true"
			}, h("circle", {
				cx: 8,
				cy: 8,
				r: 6.25,
				stroke: "currentColor",
				strokeWidth: 1.35
			}), h("path", {
				d: "M8 4.6V8.1L10.4 9.6",
				stroke: "currentColor",
				strokeWidth: 1.35,
				strokeLinecap: "round",
				strokeLinejoin: "round"
			}));
			return h("span", {
				title: props?.title,
				style: {
					display: "inline-flex",
					alignItems: "center",
					justifyContent: "center",
					flex: "0 0 auto",
					color: DIM
				}
			}, icon);
		}
		const FETCH_TIMEOUT_MS = 15e3;
		const GLOBAL_WORKSPACE = "__global__";
		const DIM = "var(--dsw-alias-label-tertiary, rgba(128,128,128,0.85))";
		const ACCENT = "var(--dsw-alias-state-business-primary, #3b82f6)";
		const BRANCH = "var(--st-branch, " + LIGHT_PALETTE.branch + ")";
		const MANUAL = "var(--st-manual, " + LIGHT_PALETTE.manual + ")";
		const FIRST_NUDGE = "var(--st-await-parent, " + LIGHT_PALETTE.awaitParent + ")";
		const LAST_NUDGE = "var(--st-await-child, " + LIGHT_PALETTE.awaitChild + ")";
		const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
		function markdownLabelsOf(t) {
			return {
				code: {
					copyLabel: t("markdown.copy"),
					copiedLabel: t("markdown.copied"),
					toolbarLabels: {
						codeLabel: t("markdown.codeBlock"),
						wrapLabel: t("markdown.wrap"),
						unwrapLabel: t("markdown.unwrap")
					}
				},
				footnotes: t("markdown.footnotes")
			};
		}
		function errorText(t, r) {
			if (typeof r.code === "string" && r.code !== "") {
				const key = "error." + r.code;
				const text = t(key, r.params);
				if (text !== key) return text;
			}
			return r.error !== void 0 && r.error !== "" ? r.error : t("error.opFailed");
		}
		function postLinkAction(action, payload) {
			return fetch("/session-timeline/api/" + action, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(payload)
			}).then((r) => r.json()).catch(() => null);
		}
		function pad2(n) {
			return n < 10 ? "0" + String(n) : String(n);
		}
		function fmt(ms) {
			const d = new Date(ms);
			return dayKeyOf(ms) + " " + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
		}
		function shortId(id) {
			return id.startsWith("session-") ? id.slice(8, 16) + "…" : id.slice(0, 8) + "…";
		}
		function bucketTail(bucket, workspaces) {
			const w = (workspaces ?? []).find((x) => x.bucket === bucket);
			if (w !== void 0 && w.cwd !== null && w.cwd !== "") return w.cwd.split("/").filter(Boolean).pop() ?? w.cwd;
			return bucket.replaceAll("-", "/").split("/").filter(Boolean).pop() ?? bucket;
		}
		function cssEscape(value) {
			const escape = globalThis.CSS?.escape;
			if (typeof escape === "function") return escape(value);
			return value.replace(/["\\]/g, "\\$&");
		}
		function findChatRow(sessionId, anchorKey) {
			const scopes = [];
			for (const el of Array.from(document.querySelectorAll("[data-conversation-session=\"" + cssEscape(sessionId) + "\"] [data-conversation-scroll]"))) scopes.push(el);
			if (scopes.length === 0) for (const el of Array.from(document.querySelectorAll("[data-conversation-scroll]"))) scopes.push(el);
			for (const scope of scopes) for (const el of Array.from(scope.querySelectorAll("[data-chat-node-key]"))) if (el.dataset.chatNodeKey === anchorKey) return el;
			return null;
		}
		function scrollRowIntoView(row) {
			const scrollport = row.closest("[data-conversation-scroll]");
			if (scrollport === null) {
				row.scrollIntoView({ block: "center" });
				return;
			}
			const spRect = scrollport.getBoundingClientRect();
			const rowRect = row.getBoundingClientRect();
			scrollport.scrollTop = scrollport.scrollTop + (rowRect.top - spRect.top) - 12;
		}
		//#endregion
		//#region src/client/drag-link.ts
		const { useCallback: useCallback$2, useEffect: useEffect$3, useRef: useRef$2, useState: useState$2 } = React;
		const DRAG_THRESHOLD_PX = 6;
		const CHAIN_EXPAND_DELAY_MS = 220;
		const SNAP_BACK_MS = 230;
		function toRectBox(el) {
			const r = el.getBoundingClientRect();
			return {
				left: r.left,
				top: r.top,
				width: r.width,
				height: r.height
			};
		}
		function hitTestDrop(clientX, clientY, fromId) {
			if (typeof document === "undefined" || typeof document.elementFromPoint !== "function") return {
				targetId: null,
				targetRect: null,
				chainId: null
			};
			const el = document.elementFromPoint(clientX, clientY);
			if (el === null) return {
				targetId: null,
				targetRect: null,
				chainId: null
			};
			const sessionEl = el.closest("[data-drop-session-id]");
			const chainEl = el.closest("[data-drop-chain-id]");
			const rawSessionId = sessionEl?.getAttribute("data-drop-session-id") ?? null;
			const targetId = rawSessionId !== null && rawSessionId !== fromId ? rawSessionId : null;
			return {
				targetId,
				targetRect: targetId !== null && sessionEl !== null ? toRectBox(sessionEl) : null,
				chainId: chainEl?.getAttribute("data-drop-chain-id") ?? null
			};
		}
		function useDragLink(opts) {
			const { disabled = false, onLink } = opts;
			const [activeDrag, setActiveDrag] = useState$2(null);
			const [expandedChainId, setExpandedChainId] = useState$2(null);
			const [snapBack, setSnapBack] = useState$2(null);
			const onLinkRef = useRef$2(onLink);
			onLinkRef.current = onLink;
			const suppressClickRef = useRef$2(false);
			const expandTimerRef = useRef$2(null);
			const pendingChainRef = useRef$2(null);
			const snapTimerRef = useRef$2(null);
			const cleanupRef = useRef$2(null);
			const clearExpandTimer = useCallback$2(() => {
				if (expandTimerRef.current !== null) {
					clearTimeout(expandTimerRef.current);
					expandTimerRef.current = null;
				}
				pendingChainRef.current = null;
			}, []);
			useEffect$3(() => () => {
				clearExpandTimer();
				if (snapTimerRef.current !== null) clearTimeout(snapTimerRef.current);
				cleanupRef.current?.();
			}, [clearExpandTimer]);
			const triggerSnapBack = useCallback$2((drag) => {
				if (snapTimerRef.current !== null) clearTimeout(snapTimerRef.current);
				const dx = drag.curX - drag.startX;
				const dy = drag.curY - drag.startY;
				setSnapBack({
					node: drag.fromNode,
					originRect: drag.originRect,
					dx,
					dy,
					returning: false
				});
				requestAnimationFrame(() => {
					requestAnimationFrame(() => {
						setSnapBack((cur) => cur !== null ? {
							...cur,
							returning: true
						} : null);
					});
				});
				snapTimerRef.current = setTimeout(() => {
					snapTimerRef.current = null;
					setSnapBack(null);
				}, SNAP_BACK_MS);
			}, []);
			const startDrag = useCallback$2((ev, node) => {
				if (disabled || ev.button !== 0) return;
				const tgt = ev.target;
				if (tgt !== null && tgt.closest("button, a, input, select, textarea") !== null) return;
				cleanupRef.current?.();
				const originRect = toRectBox(ev.currentTarget);
				const startX = ev.clientX;
				const startY = ev.clientY;
				let moved = false;
				let latest = null;
				const onMove = (me) => {
					const dx = me.clientX - startX;
					const dy = me.clientY - startY;
					if (!moved) {
						if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
						moved = true;
						suppressClickRef.current = true;
					}
					me.preventDefault();
					const hit = hitTestDrop(me.clientX, me.clientY, node.id);
					latest = {
						fromNode: node,
						originRect,
						startX,
						startY,
						curX: me.clientX,
						curY: me.clientY,
						hoverTargetId: hit.targetId,
						hoverTargetRect: hit.targetRect,
						hoverChainId: hit.chainId
					};
					setActiveDrag(latest);
					if (hit.chainId !== null) {
						if (pendingChainRef.current !== hit.chainId) {
							clearExpandTimer();
							pendingChainRef.current = hit.chainId;
							const cid = hit.chainId;
							expandTimerRef.current = setTimeout(() => {
								expandTimerRef.current = null;
								setExpandedChainId(cid);
							}, CHAIN_EXPAND_DELAY_MS);
						}
					} else clearExpandTimer();
				};
				const finish = (cancelled) => {
					cleanup();
					clearExpandTimer();
					setExpandedChainId(null);
					setActiveDrag(null);
					if (!moved || latest === null) return;
					if (!cancelled && latest.hoverTargetId !== null && latest.hoverTargetId !== node.id) onLinkRef.current(node.id, latest.hoverTargetId);
					else triggerSnapBack(latest);
					setTimeout(() => {
						suppressClickRef.current = false;
					}, 0);
				};
				const onUp = () => finish(false);
				const onCancel = () => finish(true);
				const onKey = (ke) => {
					if (ke.key === "Escape") finish(true);
				};
				const cleanup = () => {
					window.removeEventListener("pointermove", onMove);
					window.removeEventListener("pointerup", onUp);
					window.removeEventListener("pointercancel", onCancel);
					window.removeEventListener("keydown", onKey);
					cleanupRef.current = null;
				};
				cleanupRef.current = cleanup;
				window.addEventListener("pointermove", onMove);
				window.addEventListener("pointerup", onUp);
				window.addEventListener("pointercancel", onCancel);
				window.addEventListener("keydown", onKey);
			}, [
				disabled,
				clearExpandTimer,
				triggerSnapBack
			]);
			const consumeSuppressClick = useCallback$2(() => {
				if (!suppressClickRef.current) return false;
				suppressClickRef.current = false;
				return true;
			}, []);
			return {
				draggingId: activeDrag?.fromNode.id ?? null,
				hoverTargetId: activeDrag?.hoverTargetId ?? null,
				expandedChainId,
				activeDrag,
				snapBack,
				startDrag,
				consumeSuppressClick
			};
		}
		function DragOverlay(props) {
			const { drag, snapBack, nodesById, t } = props;
			if (drag === null && snapBack === null) return null;
			const items = [];
			if (drag !== null) {
				const ox = drag.originRect.left + drag.originRect.width / 2;
				const oy = drag.originRect.top + drag.originRect.height / 2;
				const tx = drag.hoverTargetRect !== null ? drag.hoverTargetRect.left + drag.hoverTargetRect.width / 2 : drag.curX;
				const ty = drag.hoverTargetRect !== null ? drag.hoverTargetRect.top + drag.hoverTargetRect.height / 2 : drag.curY;
				const targetNode = drag.hoverTargetId !== null ? nodesById.get(drag.hoverTargetId) : void 0;
				const reverse = targetNode !== void 0 && drag.fromNode.createdAt > targetNode.createdAt;
				const sx = reverse ? tx : ox;
				const sy = reverse ? ty : oy;
				const ex = reverse ? ox : tx;
				const ey = reverse ? oy : ty;
				const mx = (sx + ex) / 2;
				const my = (sy + ey) / 2;
				const pathD = `M ${sx} ${sy} Q ${mx + Math.min(48, Math.hypot(ex - sx, ey - sy) * .22)} ${my}, ${ex} ${ey}`;
				items.push(h("svg", {
					key: "st-drag-svg",
					style: {
						position: "fixed",
						inset: 0,
						width: "100vw",
						height: "100vh",
						pointerEvents: "none",
						zIndex: 9998
					}
				}, h("defs", null, h("marker", {
					id: "st-drag-arrow",
					markerWidth: 8,
					markerHeight: 8,
					refX: 6.5,
					refY: 4,
					orient: "auto"
				}, h("path", {
					d: "M0,0.5 L7.5,4 L0,7.5 z",
					fill: MANUAL
				}))), h("circle", {
					cx: ox,
					cy: oy,
					r: 4,
					fill: MANUAL,
					opacity: .85
				}), h("path", {
					d: pathD,
					fill: "none",
					stroke: MANUAL,
					strokeWidth: 2.2,
					strokeDasharray: "6 4",
					markerEnd: "url(#st-drag-arrow)",
					opacity: .95
				})));
				const dx = drag.curX - drag.startX;
				const dy = drag.curY - drag.startY;
				const ghostW = Math.min(260, Math.max(160, drag.originRect.width));
				items.push(h("div", {
					key: "st-drag-ghost",
					style: {
						position: "fixed",
						left: drag.originRect.left,
						top: drag.originRect.top,
						width: ghostW,
						transform: `translate3d(${dx}px, ${dy}px, 0) scale(1.02)`,
						pointerEvents: "none",
						zIndex: 9999,
						padding: "6px 10px",
						borderRadius: 8,
						boxSizing: "border-box",
						background: "var(--st-surface-elevated)",
						border: "1.5px solid " + MANUAL,
						boxShadow: "0 8px 24px rgba(0, 0, 0, 0.32)",
						opacity: .94,
						display: "flex",
						flexDirection: "column",
						gap: 2
					}
				}, h("div", { style: {
					fontSize: 12,
					fontWeight: 600,
					overflow: "hidden",
					textOverflow: "ellipsis",
					whiteSpace: "nowrap"
				} }, drag.fromNode.title ?? t("node.untitled")), h("div", { style: {
					display: "flex",
					alignItems: "center",
					justifyContent: "space-between",
					gap: 6,
					fontSize: 10.5
				} }, h("span", { style: {
					fontFamily: MONO,
					color: DIM
				} }, dayKeyOf(drag.fromNode.createdAt)), h("span", { style: {
					color: MANUAL,
					fontWeight: 500
				} }, drag.hoverTargetId !== null ? t("drag.dropToLink") : t("drag.pickNode")))));
			} else if (snapBack !== null) {
				const ghostW = Math.min(260, Math.max(160, snapBack.originRect.width));
				items.push(h("div", {
					key: "st-drag-snap",
					className: "st-drag-ghost-snap",
					style: {
						position: "fixed",
						left: snapBack.originRect.left,
						top: snapBack.originRect.top,
						width: ghostW,
						transform: snapBack.returning ? "translate3d(0px, 0px, 0) scale(1)" : `translate3d(${snapBack.dx}px, ${snapBack.dy}px, 0) scale(1.02)`,
						opacity: snapBack.returning ? .15 : .92,
						pointerEvents: "none",
						zIndex: 9999,
						padding: "6px 10px",
						borderRadius: 8,
						boxSizing: "border-box",
						background: "var(--st-surface-elevated)",
						border: "1.5px solid " + MANUAL,
						boxShadow: "0 4px 14px rgba(0, 0, 0, 0.22)"
					}
				}, h("div", { style: {
					fontSize: 12,
					fontWeight: 600,
					overflow: "hidden",
					textOverflow: "ellipsis",
					whiteSpace: "nowrap"
				} }, snapBack.node.title ?? t("node.untitled"))));
			}
			return h(React.Fragment, null, ...items);
		}
		//#endregion
		//#region src/client/gravity-pool.ts
		/**
		* Gravity Pool (引力球池) — Crystal Cat's-Eye Glass Marbles & Tiered Metallic Chain Orbs.
		*
		* - Converts ALL sessions in the active scope into translucent crystal cat's-eye glass marbles
		*   with colored caustic light pools, internal glass swirls, and fixed studio reflections.
		* - Uses Position-Based Dynamics (PBD) + deduplicated O(N) spatial-hash collision grid +
		*   per-body sleep counters so even 1,000+ sessions pour in <0.7s and settle 100% motionless.
		* - Scroll-aware bidirectional entry (above falls down, below surges up, on-screen melts in place).
		* - Uniform bottom-edge gravity (GRAVITY_X = 0) + 4-tier iridescent metallic chain orbs.
		*/
		const { useEffect: useEffect$2, useRef: useRef$1 } = React;
		const METAL_TIERS = {
			1: {
				tier: 1,
				coreTint: "rgba(148, 163, 184, 0.22)",
				midTint: "rgba(226, 232, 240, 0.34)",
				specTint: "rgba(248, 250, 252, 0.80)",
				rimWidth: 1.5,
				prismAlpha: .48,
				sheenAlpha: .34
			},
			2: {
				tier: 2,
				coreTint: "rgba(217, 119, 6, 0.24)",
				midTint: "rgba(253, 230, 138, 0.38)",
				specTint: "rgba(254, 249, 195, 0.88)",
				rimWidth: 1.85,
				prismAlpha: .66,
				sheenAlpha: .44
			},
			3: {
				tier: 3,
				coreTint: "rgba(168, 85, 247, 0.22)",
				midTint: "rgba(233, 213, 255, 0.42)",
				specTint: "rgba(255, 255, 255, 0.94)",
				rimWidth: 2.15,
				prismAlpha: .82,
				sheenAlpha: .56
			},
			4: {
				tier: 4,
				coreTint: "rgba(15, 23, 42, 0.44)",
				midTint: "rgba(129, 140, 248, 0.38)",
				specTint: "rgba(255, 255, 255, 0.98)",
				rimWidth: 2.5,
				prismAlpha: .96,
				sheenAlpha: .68
			}
		};
		const PRISM_STOPS = [
			"#0a84ff",
			"#5e5ce6",
			"#bf5af2",
			"#ff375f",
			"#ff9f0a",
			"#30d158",
			"#40c8e0",
			"#0a84ff"
		];
		function metalTierForCount(count) {
			if (count >= 8) return 4;
			if (count >= 5) return 3;
			if (count >= 3) return 2;
			return 1;
		}
		const GRAVITY_Y = 1650;
		const MORPH_MS = 220;
		const REWIND_MS = 720;
		const AIR_DAMPING = .975;
		const FLOOR_FRICTION = .82;
		const SLEEP_SPEED = 18;
		const SLEEP_FRAMES_REQ = 10;
		const WAKE_SPEED = 95;
		const PAD = 10;
		function easeOutCubic(t) {
			const k = 1 - Math.max(0, Math.min(1, t));
			return 1 - k * k * k;
		}
		function hexToRgb(hex) {
			const clean = hex.replace("#", "");
			if (clean.length === 3) return [
				parseInt(clean[0] + clean[0], 16) || 100,
				parseInt(clean[1] + clean[1], 16) || 150,
				parseInt(clean[2] + clean[2], 16) || 240
			];
			const n = parseInt(clean.slice(0, 6), 16);
			if (Number.isNaN(n)) return [
				59,
				130,
				246
			];
			return [
				n >> 16 & 255,
				n >> 8 & 255,
				n & 255
			];
		}
		function rgba([r, g, b], a) {
			return `rgba(${r},${g},${b},${a})`;
		}
		function drawRoundedRect(ctx, x, y, w, hVal, radius) {
			const r = Math.min(radius, w / 2, hVal / 2);
			ctx.beginPath();
			ctx.moveTo(x + r, y);
			ctx.arcTo(x + w, y, x + w, y + hVal, r);
			ctx.arcTo(x + w, y + hVal, x, y + hVal, r);
			ctx.arcTo(x, y + hVal, x, y, r);
			ctx.arcTo(x, y, x + w, y, r);
			ctx.closePath();
		}
		function createMarbleSpriteSet(color, r, archived, dpr, specCache) {
			const rgb = hexToRgb(color);
			const qR = Math.max(4, Math.round(r * 2) / 2);
			const causticHalf = Math.ceil(qR * 1.9);
			const caustic = document.createElement("canvas");
			caustic.width = Math.round(causticHalf * 2 * dpr);
			caustic.height = Math.round(causticHalf * 2 * dpr);
			const cctx = caustic.getContext("2d");
			cctx.scale(dpr, dpr);
			cctx.translate(causticHalf, causticHalf);
			const pool = cctx.createRadialGradient(qR * .28, qR * .56, qR * .08, qR * .26, qR * .54, qR * 1.35);
			pool.addColorStop(0, rgba(rgb, .52));
			pool.addColorStop(.42, rgba(rgb, .24));
			pool.addColorStop(1, rgba(rgb, 0));
			cctx.fillStyle = pool;
			cctx.beginPath();
			cctx.ellipse(qR * .26, qR * .54, qR * 1.25, qR * .78, .14, 0, Math.PI * 2);
			cctx.fill();
			const shadow = cctx.createRadialGradient(-qR * .05, qR * .44, qR * .05, 0, qR * .44, qR * 1.02);
			shadow.addColorStop(0, "rgba(0, 0, 0, 0.58)");
			shadow.addColorStop(.55, "rgba(0, 0, 0, 0.22)");
			shadow.addColorStop(1, "rgba(0, 0, 0, 0)");
			cctx.fillStyle = shadow;
			cctx.beginPath();
			cctx.ellipse(0, qR * .44, qR * .96, qR * .62, 0, 0, Math.PI * 2);
			cctx.fill();
			const coreHalf = Math.ceil(qR + 2);
			const core = document.createElement("canvas");
			core.width = Math.round(coreHalf * 2 * dpr);
			core.height = Math.round(coreHalf * 2 * dpr);
			const gctx = core.getContext("2d");
			gctx.scale(dpr, dpr);
			gctx.translate(coreHalf, coreHalf);
			gctx.save();
			gctx.beginPath();
			gctx.arc(0, 0, qR, 0, Math.PI * 2);
			gctx.clip();
			const glass = gctx.createRadialGradient(-qR * .2, -qR * .2, qR * .08, 0, 0, qR);
			glass.addColorStop(0, rgba(rgb, .14));
			glass.addColorStop(.55, rgba(rgb, .34));
			glass.addColorStop(.84, rgba(rgb, .72));
			glass.addColorStop(1, "rgba(4, 8, 18, 0.72)");
			gctx.fillStyle = glass;
			gctx.fillRect(-qR, -qR, qR * 2, qR * 2);
			const swirlGrad = gctx.createLinearGradient(-qR * .85, -qR * .4, qR * .85, qR * .4);
			swirlGrad.addColorStop(0, rgba(rgb, .12));
			swirlGrad.addColorStop(.35, rgba(rgb, .96));
			swirlGrad.addColorStop(.55, "rgba(255, 255, 255, 0.82)");
			swirlGrad.addColorStop(.75, rgba(rgb, .92));
			swirlGrad.addColorStop(1, rgba(rgb, .1));
			gctx.fillStyle = swirlGrad;
			gctx.beginPath();
			gctx.moveTo(-qR * .78, -qR * .18);
			gctx.bezierCurveTo(-qR * .18, -qR * .62, qR * .26, qR * .62, qR * .78, qR * .14);
			gctx.bezierCurveTo(qR * .24, qR * .22, -qR * .2, -qR * .18, -qR * .78, -qR * .18);
			gctx.closePath();
			gctx.fill();
			gctx.fillStyle = rgba(rgb, .58);
			gctx.beginPath();
			gctx.ellipse(qR * .06, -qR * .04, qR * .64, qR * .18, -.45, 0, Math.PI * 2);
			gctx.fill();
			gctx.fillStyle = "rgba(255, 255, 255, 0.55)";
			gctx.beginPath();
			gctx.arc(-qR * .18, qR * .16, Math.max(.9, qR * .08), 0, Math.PI * 2);
			gctx.fill();
			gctx.restore();
			const specKey = `${qR}:${archived ? 1 : 0}`;
			let specular = specCache.get(specKey);
			if (specular === void 0) {
				specular = document.createElement("canvas");
				specular.width = Math.round(coreHalf * 2 * dpr);
				specular.height = Math.round(coreHalf * 2 * dpr);
				const sctx = specular.getContext("2d");
				sctx.scale(dpr, dpr);
				sctx.translate(coreHalf, coreHalf);
				const exitGlow = sctx.createRadialGradient(qR * .34, qR * .48, qR * .03, qR * .32, qR * .44, qR * .62);
				exitGlow.addColorStop(0, "rgba(255, 255, 255, 0.72)");
				exitGlow.addColorStop(.45, "rgba(255, 255, 255, 0.22)");
				exitGlow.addColorStop(1, "rgba(255, 255, 255, 0)");
				sctx.fillStyle = exitGlow;
				sctx.beginPath();
				sctx.arc(0, 0, qR - .5, 0, Math.PI * 2);
				sctx.fill();
				const softbox = sctx.createLinearGradient(-qR * .6, -qR * .85, qR * .1, -qR * .1);
				softbox.addColorStop(0, "rgba(255, 255, 255, 0.92)");
				softbox.addColorStop(.65, "rgba(255, 255, 255, 0.28)");
				softbox.addColorStop(1, "rgba(255, 255, 255, 0)");
				sctx.fillStyle = softbox;
				sctx.beginPath();
				sctx.ellipse(-qR * .28, -qR * .44, qR * .42, qR * .2, -.55, 0, Math.PI * 2);
				sctx.fill();
				sctx.fillStyle = "rgba(255, 255, 255, 0.98)";
				sctx.beginPath();
				sctx.arc(-qR * .38, -qR * .48, Math.max(1.1, qR * .14), 0, Math.PI * 2);
				sctx.fill();
				const rim = sctx.createLinearGradient(0, -qR, 0, qR);
				rim.addColorStop(0, archived ? "rgba(255, 255, 255, 0.85)" : "rgba(255, 255, 255, 0.66)");
				rim.addColorStop(.5, "rgba(255, 255, 255, 0.14)");
				rim.addColorStop(1, "rgba(255, 255, 255, 0.42)");
				sctx.strokeStyle = rim;
				sctx.lineWidth = archived ? 1.25 : .9;
				if (archived) sctx.setLineDash([3, 2.5]);
				sctx.beginPath();
				sctx.arc(0, 0, qR - .45, 0, Math.PI * 2);
				sctx.stroke();
				specCache.set(specKey, specular);
			}
			return {
				caustic,
				causticHalf,
				core,
				coreHalf,
				specular,
				specHalf: coreHalf
			};
		}
		function drawMorphingBar(ctx, b, m) {
			const w = b.originW + (b.r * 2 - b.originW) * m;
			const hh = b.originH + (b.r * 2 - b.originH) * m;
			const rad = 8 + (b.r - 8) * m;
			const lx = b.x - w / 2;
			const ly = b.y - hh / 2;
			ctx.save();
			drawRoundedRect(ctx, lx, ly, w, hh, rad);
			ctx.fillStyle = b.color;
			ctx.globalAlpha = .88 - .25 * m;
			ctx.fill();
			ctx.globalAlpha = 1;
			const rim = ctx.createLinearGradient(lx, ly, lx, ly + hh);
			rim.addColorStop(0, "rgba(255, 255, 255, 0.55)");
			rim.addColorStop(1, "rgba(255, 255, 255, 0.12)");
			ctx.strokeStyle = rim;
			ctx.lineWidth = b.archived ? 1.2 : .85;
			if (b.archived) ctx.setLineDash([4, 3]);
			ctx.stroke();
			if (m < .42) {
				ctx.globalAlpha = 1 - m / .42;
				ctx.fillStyle = "#ffffff";
				ctx.font = "500 11.5px -apple-system, BlinkMacSystemFont, \"SF Pro Text\", system-ui, sans-serif";
				ctx.textBaseline = "middle";
				ctx.save();
				ctx.clip();
				ctx.fillText(b.title, lx + 10, b.y);
				ctx.restore();
			}
			ctx.restore();
		}
		function drawMarbleSprite(ctx, b, sprites, insideOrb = false) {
			if (b.onScreen && b.morph < .98) {
				drawMorphingBar(ctx, b, Math.max(0, Math.min(1, b.morph)));
				return;
			}
			if (!insideOrb) ctx.drawImage(sprites.caustic, b.x - sprites.causticHalf, b.y - sprites.causticHalf, sprites.causticHalf * 2, sprites.causticHalf * 2);
			ctx.save();
			ctx.translate(b.x, b.y);
			ctx.rotate(b.angle);
			ctx.drawImage(sprites.core, -sprites.coreHalf, -sprites.coreHalf, sprites.coreHalf * 2, sprites.coreHalf * 2);
			ctx.restore();
			ctx.drawImage(sprites.specular, b.x - sprites.specHalf, b.y - sprites.specHalf, sprites.specHalf * 2, sprites.specHalf * 2);
		}
		function makePrismStroke(ctx, cx, cy, r, rot) {
			const conic = ctx.createConicGradient;
			if (typeof conic === "function") {
				const g = conic.call(ctx, rot, cx, cy);
				for (let i = 0; i < PRISM_STOPS.length; i += 1) g.addColorStop(i / (PRISM_STOPS.length - 1), PRISM_STOPS[i]);
				return g;
			}
			const lg = ctx.createLinearGradient(cx + Math.cos(rot) * r, cy + Math.sin(rot) * r, cx - Math.cos(rot) * r, cy - Math.sin(rot) * r);
			for (let i = 0; i < PRISM_STOPS.length; i += 1) lg.addColorStop(i / (PRISM_STOPS.length - 1), PRISM_STOPS[i]);
			return lg;
		}
		function drawChainOrbBack(ctx, bubble) {
			if (bubble.alpha <= .02) return;
			const r = bubble.outerR;
			const spec = METAL_TIERS[bubble.tier];
			ctx.save();
			ctx.globalAlpha = bubble.alpha;
			const sg = ctx.createRadialGradient(bubble.cx, bubble.cy + r * .46, r * .15, bubble.cx, bubble.cy + r * .46, r * 1.28);
			sg.addColorStop(0, "rgba(0, 0, 0, 0.52)");
			sg.addColorStop(.6, "rgba(0, 0, 0, 0.18)");
			sg.addColorStop(1, "rgba(0, 0, 0, 0)");
			ctx.fillStyle = sg;
			ctx.beginPath();
			ctx.ellipse(bubble.cx, bubble.cy + r * .46, r * 1.14, r * .88, 0, 0, Math.PI * 2);
			ctx.fill();
			const cavity = ctx.createRadialGradient(bubble.cx, bubble.cy, r * .08, bubble.cx, bubble.cy, r);
			cavity.addColorStop(0, "rgba(255, 255, 255, 0.05)");
			cavity.addColorStop(.64, spec.coreTint);
			cavity.addColorStop(1, spec.midTint);
			ctx.fillStyle = cavity;
			ctx.beginPath();
			ctx.arc(bubble.cx, bubble.cy, r, 0, Math.PI * 2);
			ctx.fill();
			ctx.restore();
		}
		function drawChainOrbFront(ctx, bubble, elapsedSec) {
			if (bubble.alpha <= .02) return;
			const r = bubble.outerR;
			const spec = METAL_TIERS[bubble.tier];
			const rot = bubble.angle + elapsedSec * (.45 + bubble.tier * .22);
			const prismGrad = makePrismStroke(ctx, bubble.cx, bubble.cy, r, rot);
			ctx.save();
			ctx.globalAlpha = bubble.alpha;
			const fresnel = ctx.createRadialGradient(bubble.cx - r * .18, bubble.cy - r * .22, r * .12, bubble.cx, bubble.cy, r);
			fresnel.addColorStop(0, "rgba(255, 255, 255, 0.10)");
			fresnel.addColorStop(.52, "rgba(255, 255, 255, 0.02)");
			fresnel.addColorStop(.76, spec.coreTint);
			fresnel.addColorStop(.92, spec.midTint);
			fresnel.addColorStop(1, "rgba(15, 23, 42, 0.34)");
			ctx.beginPath();
			ctx.arc(bubble.cx, bubble.cy, r, 0, Math.PI * 2);
			ctx.fillStyle = fresnel;
			ctx.fill();
			ctx.save();
			ctx.beginPath();
			ctx.arc(bubble.cx, bubble.cy, r - .8, 0, Math.PI * 2);
			ctx.clip();
			ctx.save();
			ctx.translate(bubble.cx, bubble.cy);
			ctx.rotate(rot * .4);
			ctx.globalAlpha = bubble.alpha * spec.sheenAlpha;
			const metalSweep = ctx.createLinearGradient(-r, -r * .4, r, r * .4);
			metalSweep.addColorStop(0, "rgba(255,255,255,0)");
			metalSweep.addColorStop(.28, spec.midTint);
			metalSweep.addColorStop(.5, spec.specTint);
			metalSweep.addColorStop(.72, spec.midTint);
			metalSweep.addColorStop(1, "rgba(255,255,255,0)");
			ctx.strokeStyle = metalSweep;
			ctx.lineWidth = r * (.14 + bubble.tier * .03);
			ctx.beginPath();
			ctx.arc(0, 0, r * .86, 0, Math.PI * 2);
			ctx.stroke();
			ctx.restore();
			const domeLight = ctx.createLinearGradient(bubble.cx, bubble.cy - r, bubble.cx, bubble.cy - r * .08);
			domeLight.addColorStop(0, spec.specTint);
			domeLight.addColorStop(.55, "rgba(255, 255, 255, 0.12)");
			domeLight.addColorStop(1, "rgba(255, 255, 255, 0)");
			ctx.fillStyle = domeLight;
			ctx.beginPath();
			ctx.ellipse(bubble.cx - r * .06, bubble.cy - r * .56, r * .62, r * .28, -.1, 0, Math.PI * 2);
			ctx.fill();
			ctx.restore();
			ctx.save();
			ctx.globalAlpha = bubble.alpha * spec.prismAlpha;
			ctx.strokeStyle = prismGrad;
			ctx.lineWidth = spec.rimWidth;
			ctx.beginPath();
			ctx.arc(bubble.cx, bubble.cy, r - spec.rimWidth * .5, 0, Math.PI * 2);
			ctx.stroke();
			ctx.restore();
			ctx.strokeStyle = spec.specTint;
			ctx.globalAlpha = bubble.alpha * (.48 + bubble.tier * .11);
			ctx.lineWidth = .9;
			ctx.beginPath();
			ctx.arc(bubble.cx, bubble.cy, r - 2.3, Math.PI * 1.08, Math.PI * 1.72);
			ctx.stroke();
			if (bubble.tier >= 3) {
				ctx.globalAlpha = bubble.alpha * (bubble.tier === 4 ? .68 : .45);
				ctx.strokeStyle = prismGrad;
				ctx.lineWidth = 1;
				ctx.beginPath();
				ctx.arc(bubble.cx, bubble.cy, r - 4, Math.PI * .08, Math.PI * .46);
				ctx.stroke();
			}
			for (let p = 0; p < bubble.tier; p += 1) {
				const a = -Math.PI / 2 + (p - (bubble.tier - 1) / 2) * .22;
				const px = bubble.cx + Math.cos(a) * (r - 3.6);
				const py = bubble.cy + Math.sin(a) * (r - 3.6);
				ctx.globalAlpha = bubble.alpha * .88;
				ctx.fillStyle = spec.specTint;
				ctx.beginPath();
				ctx.arc(px, py, 1.35, 0, Math.PI * 2);
				ctx.fill();
			}
			ctx.restore();
		}
		function packMemberOffsets(members, outerR) {
			const n = members.length;
			const mr = members[0].r;
			if (n === 2) {
				const d = mr + .6;
				members[0].localX = -d;
				members[0].localY = 0;
				members[1].localX = d;
				members[1].localY = 0;
				return;
			}
			const innerRing = Math.max(4, outerR - mr - 4.5);
			for (let i = 0; i < n; i += 1) {
				if (n >= 5 && i === 0) {
					members[i].localX = 0;
					members[i].localY = 0;
					continue;
				}
				const ringCount = n >= 5 ? n - 1 : n;
				const angle = (n >= 5 ? i - 1 : i) / ringCount * Math.PI * 2 - Math.PI / 2;
				const rad = Math.min(innerRing, mr * (n <= 4 ? 1.16 : 1.56));
				members[i].localX = Math.cos(angle) * rad;
				members[i].localY = Math.sin(angle) * rad;
			}
		}
		function buildSimulation(items, width, height) {
			const total = Math.max(1, items.length);
			const usableArea = Math.max(12e3, width * height * .5);
			const baseR = Math.max(5.5, Math.min(16, Math.sqrt(usableArea / (total * Math.PI * 1.9))));
			const pourSpanMs = Math.min(680, total * 12);
			const stepDelay = total > 1 ? pourSpanMs / total : 0;
			const spanX = Math.max(24, width - (PAD + baseR) * 2);
			const balls = [];
			const byChain = /* @__PURE__ */ new Map();
			for (let i = 0; i < items.length; i += 1) {
				const it = items[i];
				const isChainMember = it.chainId !== null && it.memberTotal > 1;
				const r = isChainMember ? Math.max(4.5, baseR * (it.memberTotal > 5 ? .62 : .74)) : baseR;
				const spawnW = isChainMember ? Math.max(20, Math.min(54, it.w / it.memberTotal)) : it.w;
				const goldenFrac = (i * .61803398875 + it.memberIndex * .19) % 1;
				const offscreenX = PAD + r + goldenFrac * spanX;
				const ox = it.onScreen ? isChainMember ? it.x + 8 + spawnW * it.memberIndex * .85 : it.x : offscreenX;
				const cx = it.onScreen ? ox + spawnW / 2 : ox;
				let cy;
				let vy;
				let enteredBottom = true;
				if (it.onScreen) {
					cy = it.y + it.h / 2;
					vy = 0;
				} else if (it.offscreenDir === "below") {
					cy = height + r + 14 + i % 4 * 8;
					vy = -(640 + Math.min(340, height * .72) + i % 5 * 44);
					enteredBottom = false;
				} else {
					cy = -r - 14 - i % 4 * 8;
					vy = 180 + i % 3 * 45;
				}
				const vx = it.onScreen ? (i % 5 - 2) * 10 : (i % 7 - 3) * 16;
				const rewindTargetY = it.onScreen ? it.y : it.offscreenDir === "below" ? height + r * 2 + 24 : -r * 2 - 24;
				const delayMs = it.onScreen ? i * Math.min(12, stepDelay) + (isChainMember ? it.memberIndex * 32 : 0) : i * stepDelay + (isChainMember ? it.memberIndex * 28 : 0);
				const ball = {
					id: it.id,
					chainId: it.chainId,
					title: it.title,
					color: it.color,
					archived: it.archived,
					onScreen: it.onScreen,
					enteredBottom,
					asleep: false,
					sleepFrames: 0,
					originX: it.onScreen ? isChainMember ? it.x + it.w / it.memberTotal * it.memberIndex : it.x : cx - r,
					originY: rewindTargetY,
					originW: it.onScreen ? isChainMember ? it.w / it.memberTotal : it.w : r * 2,
					originH: it.onScreen ? it.h : r * 2,
					r,
					delayMs,
					x: cx,
					y: cy,
					prevX: cx,
					prevY: cy,
					vx,
					vy,
					angle: i * .9 % (Math.PI * 2),
					rx: cx,
					ry: cy,
					morph: it.onScreen ? 0 : 1,
					localX: 0,
					localY: 0
				};
				balls.push(ball);
				if (isChainMember && it.chainId !== null) {
					const list = byChain.get(it.chainId);
					if (list === void 0) byChain.set(it.chainId, [ball]);
					else list.push(ball);
				}
			}
			const bubbles = [];
			for (const [chainId, members] of byChain) {
				if (members.length < 2) continue;
				const readyMs = Math.max(...members.map((m) => m.delayMs)) + 240;
				const mr = members[0].r;
				const outerR = Math.min(44, Math.max(mr * 2.15, Math.round(mr * (1.15 + Math.sqrt(members.length) * .76) + 5)));
				packMemberOffsets(members, outerR);
				bubbles.push({
					chainId,
					members,
					tier: metalTierForCount(members.length),
					cx: members[0].x,
					cy: members[0].y,
					prevX: members[0].x,
					prevY: members[0].y,
					vx: 0,
					vy: 0,
					angle: 0,
					outerR,
					alpha: 0,
					readyMs,
					fused: false,
					asleep: false,
					sleepFrames: 0
				});
			}
			return {
				balls,
				bubbles
			};
		}
		function clampPositionToWalls(body, W, H) {
			if (body.x < PAD + body.r) body.x = PAD + body.r;
			if (body.x > W - PAD - body.r) body.x = W - PAD - body.r;
			if (!body.enteredBottom) {
				if (body.y <= H - PAD - body.r) body.enteredBottom = true;
			} else if (body.y > H - PAD - body.r) body.y = H - PAD - body.r;
			if (body.y < -body.r * 4) body.y = -body.r * 4;
		}
		/** Pure Position-Based Dynamics (PBD) overlap solver: zero elastic feedback jitter. */
		function resolvePositionPair(a, b) {
			if (a.asleep && b.asleep) return;
			const dx = b.x - a.x;
			const dy = b.y - a.y;
			const minD = a.r + b.r + .5;
			const d2 = dx * dx + dy * dy;
			if (d2 >= minD * minD) return;
			const dist = Math.sqrt(d2) || .01;
			const overlap = minD - dist;
			const nx = dx / dist;
			const ny = dy / dist;
			if (a.asleep && (overlap > 2.2 || Math.hypot(b.vx, b.vy) > WAKE_SPEED)) {
				a.asleep = false;
				a.sleepFrames = 0;
			}
			if (b.asleep && (overlap > 2.2 || Math.hypot(a.vx, a.vy) > WAKE_SPEED)) {
				b.asleep = false;
				b.sleepFrames = 0;
			}
			if (a.asleep && !b.asleep) {
				b.x += nx * overlap;
				b.y += ny * overlap;
			} else if (b.asleep && !a.asleep) {
				a.x -= nx * overlap;
				a.y -= ny * overlap;
			} else {
				const half = overlap * .5;
				a.x -= nx * half;
				a.y -= ny * half;
				b.x += nx * half;
				b.y += ny * half;
			}
		}
		function solveGridPositions(bodies, W, H) {
			let maxR = 12;
			for (const b of bodies) if (b.r > maxR) maxR = b.r;
			const cellSize = Math.max(16, maxR * 2.25);
			const cols = Math.max(1, Math.ceil(W / cellSize));
			const grid = /* @__PURE__ */ new Map();
			for (const b of bodies) {
				const cx = Math.max(0, Math.min(cols - 1, Math.floor(b.x / cellSize)));
				const key = Math.max(0, Math.floor(b.y / cellSize)) * cols + cx;
				const bucket = grid.get(key);
				if (bucket === void 0) grid.set(key, [b]);
				else bucket.push(b);
			}
			for (const b of bodies) {
				const cx = Math.max(0, Math.min(cols - 1, Math.floor(b.x / cellSize)));
				const cy = Math.max(0, Math.floor(b.y / cellSize));
				for (let oy = -1; oy <= 1; oy += 1) for (let ox = -1; ox <= 1; ox += 1) {
					const nx = cx + ox;
					const ny = cy + oy;
					if (nx < 0 || nx >= cols || ny < 0) continue;
					const list = grid.get(ny * cols + nx);
					if (list === void 0) continue;
					for (const other of list) if (other.idx > b.idx) resolvePositionPair(b, other);
				}
				clampPositionToWalls(b, W, H);
			}
		}
		function stepPhysics(balls, bubbles, elapsedMs, dt, W, H, pointer) {
			const fusedChainIds = /* @__PURE__ */ new Set();
			const attractingChainIds = /* @__PURE__ */ new Set();
			for (const bubble of bubbles) if (bubble.fused) fusedChainIds.add(bubble.chainId);
			else if (elapsedMs >= bubble.readyMs) attractingChainIds.add(bubble.chainId);
			const bodies = [];
			let awakeCount = 0;
			for (const bubble of bubbles) {
				if (!bubble.fused) continue;
				bubble.alpha = Math.min(1, bubble.alpha + dt * 3.4);
				if (pointer.active) {
					const pdx = bubble.cx - pointer.x;
					const pdy = bubble.cy - pointer.y;
					const pdist = Math.hypot(pdx, pdy);
					if (pdist > 1 && pdist < bubble.outerR + 40) {
						bubble.asleep = false;
						bubble.sleepFrames = 0;
						const push = (1 - pdist / (bubble.outerR + 40)) * 560 * dt;
						bubble.vx += pdx / pdist * push;
						bubble.vy += pdy / pdist * push;
					}
				}
				bubble.prevX = bubble.cx;
				bubble.prevY = bubble.cy;
				if (!bubble.asleep) {
					awakeCount += 1;
					bubble.vy += GRAVITY_Y * dt;
					bubble.cx += bubble.vx * dt;
					bubble.cy += bubble.vy * dt;
				}
				bodies.push({
					idx: bodies.length,
					x: bubble.cx,
					y: bubble.cy,
					prevX: bubble.prevX,
					prevY: bubble.prevY,
					vx: bubble.vx,
					vy: bubble.vy,
					r: bubble.outerR,
					enteredBottom: true,
					asleep: bubble.asleep,
					sleepFrames: bubble.sleepFrames,
					bubble
				});
			}
			for (const b of balls) {
				if (b.chainId !== null && fusedChainIds.has(b.chainId)) continue;
				if (elapsedMs < b.delayMs) continue;
				if (b.onScreen) b.morph = Math.min(1, (elapsedMs - b.delayMs) / MORPH_MS);
				if (b.morph < .25) continue;
				if (pointer.active) {
					const pdx = b.x - pointer.x;
					const pdy = b.y - pointer.y;
					const pdist = Math.hypot(pdx, pdy);
					if (pdist > 1 && pdist < b.r + 36) {
						b.asleep = false;
						b.sleepFrames = 0;
						const push = (1 - pdist / (b.r + 36)) * 680 * dt;
						b.vx += pdx / pdist * push;
						b.vy += pdy / pdist * push;
					}
				}
				b.prevX = b.x;
				b.prevY = b.y;
				if (!b.asleep) {
					awakeCount += 1;
					b.vy += GRAVITY_Y * dt;
					b.x += b.vx * dt;
					b.y += b.vy * dt;
				}
				if (b.chainId === null || !attractingChainIds.has(b.chainId)) bodies.push({
					idx: bodies.length,
					x: b.x,
					y: b.y,
					prevX: b.prevX,
					prevY: b.prevY,
					vx: b.vx,
					vy: b.vy,
					r: b.r,
					enteredBottom: b.enteredBottom,
					asleep: b.asleep,
					sleepFrames: b.sleepFrames,
					ball: b
				});
			}
			for (const bubble of bubbles) {
				if (bubble.fused || elapsedMs < bubble.readyMs) continue;
				awakeCount += 1;
				let anchor = bubble.members[0];
				for (const m of bubble.members) if (m.y > anchor.y) anchor = m;
				const targetCx = Math.max(PAD + bubble.outerR, Math.min(W - PAD - bubble.outerR, anchor.x));
				const targetCy = Math.max(PAD + bubble.outerR, Math.min(H - PAD - bubble.outerR, anchor.y));
				let maxErr = 0;
				for (const m of bubble.members) {
					m.asleep = false;
					m.sleepFrames = 0;
					const tx = targetCx + m.localX;
					const ty = targetCy + m.localY;
					const dx = tx - m.x;
					const dy = ty - m.y;
					const dist = Math.hypot(dx, dy);
					if (dist > maxErr) maxErr = dist;
					const step = Math.min(1, dt * 11);
					m.x += dx * step;
					m.y += dy * step;
					m.vx *= .7;
					m.vy *= .7;
					m.enteredBottom = true;
				}
				bubble.cx = targetCx;
				bubble.cy = targetCy;
				if (maxErr < bubble.outerR * .9) bubble.alpha = Math.min(1, bubble.alpha + dt * 3.4);
				if (maxErr < 4.5) {
					bubble.fused = true;
					bubble.asleep = false;
					bubble.sleepFrames = 0;
					bubble.vx = 0;
					bubble.vy = 0;
				}
			}
			if (awakeCount === 0) return;
			for (let iter = 0; iter < 5; iter += 1) solveGridPositions(bodies, W, H);
			for (const body of bodies) {
				if (!body.asleep) {
					let nvx = (body.x - body.prevX) / dt * AIR_DAMPING;
					let nvy = (body.y - body.prevY) / dt * AIR_DAMPING;
					if (body.y >= H - PAD - body.r - .8) nvx *= FLOOR_FRICTION;
					const speed = Math.hypot(nvx, nvy);
					if (body.enteredBottom && speed < SLEEP_SPEED) {
						nvx *= .6;
						nvy *= .6;
						body.sleepFrames += 1;
						if (body.sleepFrames >= SLEEP_FRAMES_REQ) {
							body.asleep = true;
							nvx = 0;
							nvy = 0;
						}
					} else body.sleepFrames = 0;
					body.vx = nvx;
					body.vy = nvy;
				}
				if (body.ball !== void 0) {
					const b = body.ball;
					b.x = body.x;
					b.y = body.y;
					b.vx = body.vx;
					b.vy = body.vy;
					b.enteredBottom = body.enteredBottom;
					b.asleep = body.asleep;
					b.sleepFrames = body.sleepFrames;
					if (!b.asleep && Math.abs(b.vx) > 4) b.angle += b.vx * dt / Math.max(6, b.r);
				} else if (body.bubble !== void 0) {
					const bubble = body.bubble;
					bubble.cx = body.x;
					bubble.cy = body.y;
					bubble.vx = body.vx;
					bubble.vy = body.vy;
					bubble.asleep = body.asleep;
					bubble.sleepFrames = body.sleepFrames;
					if (!bubble.asleep && Math.abs(bubble.vx) > 4) bubble.angle += bubble.vx * dt / Math.max(12, bubble.outerR);
					const cos = Math.cos(bubble.angle);
					const sin = Math.sin(bubble.angle);
					for (const m of bubble.members) {
						m.x = bubble.cx + m.localX * cos - m.localY * sin;
						m.y = bubble.cy + m.localX * sin + m.localY * cos;
						m.angle = bubble.angle;
						m.morph = 1;
					}
				}
			}
		}
		function GravityPoolOverlay(props) {
			const { items, width, height, rewinding, onRewindComplete } = props;
			const canvasRef = useRef$1(null);
			const rewindingRef = useRef$1(rewinding);
			const rewindStartRef = useRef$1(null);
			const onCompleteRef = useRef$1(onRewindComplete);
			onCompleteRef.current = onRewindComplete;
			useEffect$2(() => {
				rewindingRef.current = rewinding;
				if (rewinding && rewindStartRef.current === null) rewindStartRef.current = performance.now();
			}, [rewinding]);
			useEffect$2(() => {
				const canvas = canvasRef.current;
				if (canvas === null) return;
				const ctx = canvas.getContext("2d");
				if (ctx === null) return;
				const dpr = Math.max(1, window.devicePixelRatio || 1);
				canvas.width = Math.max(1, Math.round(width * dpr));
				canvas.height = Math.max(1, Math.round(height * dpr));
				ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
				const { balls, bubbles } = buildSimulation(items, width, height);
				const specCache = /* @__PURE__ */ new Map();
				const spriteCache = /* @__PURE__ */ new Map();
				const spriteFor = (b) => {
					const key = `${b.color}:${Math.round(b.r * 2)}:${b.archived ? 1 : 0}`;
					let set = spriteCache.get(key);
					if (set === void 0) {
						set = createMarbleSpriteSet(b.color, b.r, b.archived, dpr, specCache);
						spriteCache.set(key, set);
					}
					return set;
				};
				const startMs = performance.now();
				let prevMs = startMs;
				let rewindSnapDone = false;
				let rafId = 0;
				const pointer = {
					x: -999,
					y: -999,
					active: false
				};
				const onPointerMove = (ev) => {
					const rect = canvas.getBoundingClientRect();
					pointer.x = ev.clientX - rect.left;
					pointer.y = ev.clientY - rect.top;
					pointer.active = true;
				};
				const onPointerLeave = () => {
					pointer.active = false;
				};
				canvas.addEventListener("pointermove", onPointerMove);
				canvas.addEventListener("pointerleave", onPointerLeave);
				const drawStageBackdrop = () => {
					const topGlow = ctx.createRadialGradient(width * .5, 0, 10, width * .5, 0, Math.max(width, height) * .85);
					topGlow.addColorStop(0, "rgba(255, 255, 255, 0.055)");
					topGlow.addColorStop(1, "rgba(255, 255, 255, 0)");
					ctx.fillStyle = topGlow;
					ctx.fillRect(0, 0, width, height);
					const floorGrad = ctx.createLinearGradient(0, height - 48, 0, height);
					floorGrad.addColorStop(0, "rgba(0, 0, 0, 0)");
					floorGrad.addColorStop(1, "rgba(0, 0, 0, 0.32)");
					ctx.fillStyle = floorGrad;
					ctx.fillRect(0, height - 48, width, 48);
				};
				const frame = (now) => {
					const dt = Math.min(.024, Math.max(.004, (now - prevMs) / 1e3));
					prevMs = now;
					const elapsedSec = (now - startMs) / 1e3;
					ctx.clearRect(0, 0, width, height);
					drawStageBackdrop();
					if (rewindingRef.current) {
						if (!rewindSnapDone) {
							rewindSnapDone = true;
							rewindStartRef.current = now;
							for (const b of balls) {
								b.rx = b.x;
								b.ry = b.y;
							}
						}
						const elapsed = now - (rewindStartRef.current ?? now);
						const globalT = Math.min(1, elapsed / REWIND_MS);
						for (const bubble of bubbles) bubble.alpha = Math.max(0, bubble.alpha * (1 - Math.min(1, globalT * 3.4)));
						const staggerStep = Math.min(6, 180 / Math.max(1, balls.length));
						for (let i = 0; i < balls.length; i += 1) {
							const b = balls[i];
							const stagger = (balls.length - 1 - i) * staggerStep;
							const localT = easeOutCubic(Math.max(0, (elapsed - stagger) / (REWIND_MS * .82)));
							const targetX = b.originX + b.originW / 2;
							const targetY = b.originY + b.originH / 2;
							const arcLift = Math.sin(localT * Math.PI) * 26;
							b.x = b.rx + (targetX - b.rx) * localT;
							b.y = b.ry + (targetY - b.ry) * localT - arcLift;
							b.morph = b.onScreen ? 1 - Math.max(0, (localT - .6) / .4) : 1;
						}
						for (const bubble of bubbles) drawChainOrbBack(ctx, bubble);
						for (const b of balls) drawMarbleSprite(ctx, b, spriteFor(b));
						for (const bubble of bubbles) drawChainOrbFront(ctx, bubble, elapsedSec);
						if (elapsed >= REWIND_MS + balls.length * staggerStep) {
							onCompleteRef.current();
							return;
						}
					} else {
						const elapsedMs = now - startMs;
						stepPhysics(balls, bubbles, elapsedMs, dt, width, height, pointer);
						const fusedSet = new Set(bubbles.filter((bb) => bb.fused).map((bb) => bb.chainId));
						for (const bubble of bubbles) drawChainOrbBack(ctx, bubble);
						for (const b of balls) {
							if (!b.onScreen && elapsedMs < b.delayMs) continue;
							drawMarbleSprite(ctx, b, spriteFor(b), b.chainId !== null && fusedSet.has(b.chainId));
						}
						for (const bubble of bubbles) drawChainOrbFront(ctx, bubble, elapsedSec);
					}
					rafId = requestAnimationFrame(frame);
				};
				rafId = requestAnimationFrame(frame);
				return () => {
					cancelAnimationFrame(rafId);
					canvas.removeEventListener("pointermove", onPointerMove);
					canvas.removeEventListener("pointerleave", onPointerLeave);
				};
			}, [
				items,
				width,
				height
			]);
			return h("canvas", {
				ref: canvasRef,
				style: {
					position: "absolute",
					inset: 0,
					width,
					height,
					display: "block",
					zIndex: 40,
					cursor: "grab",
					borderRadius: 14,
					background: "linear-gradient(180deg, rgba(255,255,255,0.045) 0%, rgba(148,163,184,0.03) 55%, rgba(0,0,0,0.08) 100%)",
					backdropFilter: "blur(22px) saturate(180%)",
					WebkitBackdropFilter: "blur(22px) saturate(180%)",
					boxShadow: "inset 0 0.5px 0 rgba(255,255,255,0.32), inset 0 -1px 0 rgba(255,255,255,0.08), 0 8px 28px rgba(0,0,0,0.22)",
					border: "1px solid rgba(255,255,255,0.14)"
				}
			});
		}
		//#endregion
		//#region src/client/locales.ts
		/** 客户端词典命名空间（ctx.locale.bind / slots.register 的 locale 选项）。 */
		const NS = "sessionTimeline";
		/** 简体中文词典——键位与占位符的基准。 */
		const zh = {
			"panel.title": "会话时间线",
			"fmt.count": "（{count}）",
			"guide.description": "鱼骨时间线：会话按创建时间交替分布在主轴上下，handoff/分支血缘弯折线衔接；可切「所有工作区」多线画布（每工作区一根时间线，刻度一致），拖动节点手工衔接，双击切换会话",
			"state.loading": "加载中…",
			"state.renderFailed": "会话时间线渲染失败：{message}",
			"error.noSession": "未定位当前会话，无法确定工作区",
			"error.requestFailed": "请求失败（网络/服务不可达），稍后自动重试轮询",
			"error.opFailed": "操作失败",
			"error.workspaceMissing": "工作区 {bucket} 不存在（桶不可读）",
			"error.locateMissing": "缺 session/workspace 参数",
			"error.sessionNotInBucket": "会话 {session} 不在任何工作区存储桶",
			"error.crossWorkspace": "两会话分属不同工作区，手工衔接不能跨工作区",
			"error.emptyFromTo": "from/to 不能为空",
			"error.linkSelf": "不能与自己衔接",
			"error.notTopLevel": "from/to 必须是该工作区的顶层会话",
			"error.nativeHandoff": "两会话已存在原生血缘（handoff），无需手工连线",
			"error.nativeBranch": "两会话已存在原生血缘（分支），无需手工连线",
			"error.storageRead": "存储文件读取失败：{message}",
			"error.storageWrite": "存储文件写入失败：{message}",
			"error.sessionMissing": "会话 {session} 不存在",
			"error.decodeFailed": "会话日志解码失败",
			"error.parseFailed": "解析失败：{message}",
			"error.unknownEndpoint": "未知端点 {method} {path}",
			"msg.linked": "已建立手工衔接",
			"msg.linkDuplicate": "已存在手工衔接",
			"msg.unlinked": "已断开手工衔接",
			"node.hint": "双击切换到该会话；拖到另一节点建立手工衔接",
			"node.untitled": "（无标题）",
			"node.tag.externalParent": "外部父",
			"header.workspaceTitle": "查看哪个工作区的时间线",
			"header.workspaceCurrent": "当前会话工作区",
			"header.workspaceAll": "所有工作区",
			"header.orderTitle": "时间方向",
			"header.orderOldNew": "从老到新",
			"header.orderNewOld": "从新到老",
			"header.sortTitle": "排序方式",
			"header.sortCreated": "按创建时间",
			"header.sortLast": "按最后活动",
			"header.archiveTitle": "归档会话显示",
			"header.archiveShowAll": "显示全部会话",
			"header.archiveHide": "隐藏归档会话",
			"header.laneFilter": "泳道筛选",
			"header.laneAll": "全选",
			"header.laneNone": "全不选",
			"header.laneOnlyCurrent": "只看当前工作区",
			"header.refresh": "刷新",
			"stats.unreadable": "{count} 个日志不可读",
			"stats.building": "索引构建中 {done}/{total}",
			"zoom.out": "缩小（10%）",
			"zoom.in": "放大（10%）",
			"zoom.fit": "100%（原始比例）",
			"zoom.reset": "点击复位 100%",
			"canvas.hint": "空白处按住拖拽 = 平移 · 滚轮 = 上下滚动 · 画布缩放用左上角 −/+",
			"legend.action.dragNode": "拖到另一节点",
			"legend.action.doubleClick": "双击",
			"legend.meaning.manual": "衔接",
			"legend.meaning.switchSession": "打开",
			"legend.line.handoff": "handoff 链",
			"legend.line.branch": "分支",
			"legend.line.manual": "手工衔接",
			"legend.frame.awaitParent": "待接前驱",
			"legend.frame.awaitChild": "待接后继",
			"legend.frame.archived": "归档",
			"legend.tag.handoff": "调用过 handoff 或种子开场",
			"detail.hint": "外框滚轮 = 上一轮/下一轮 · 点轮次条直达 · 内容框内滚轮翻看对话",
			"detail.open": "切换到该会话",
			"detail.rangeHint": "创建 → 最近活动",
			"detail.forkInferred": "血缘推断",
			"detail.forkSourceMissing": "来源缺失",
			"lineage.fromMissing": "父会话 {id} 不在当前视图",
			"link.disconnect": "✕",
			"link.disconnectTitle": "断开该手工衔接",
			"handoff.count": "handoff × {count}",
			"handoff.seeded": "种子开场",
			"handoff.hit": "第 {turn} 轮 · {time} · #{seq}",
			"handoff.timeUnknown": "时间未知",
			"turns.position": "第 {turn} / {total} 轮",
			"turns.jump": "定位",
			"turns.jumpTitle": "在右侧对话中定位到该轮",
			"turns.suffixHandoff": "· handoff 调用轮",
			"turns.suffixFirst": "· 首轮",
			"turns.suffixLast": "· 末轮",
			"turns.none": "无对话轮",
			"turns.barTitle": "第 {turn} 轮",
			"turns.contentHint": "滚轮上下滑动翻看对话内容",
			"turns.roleUser": "用户",
			"turns.roleAssistant": "助手",
			"turns.noUserText": "（无文本）",
			"turns.noAssistantReply": "（本轮暂无助手回复）",
			"turns.reasoningPrefix": "[推理] ",
			"turns.truncated": "…（已截断）",
			"markdown.copy": "复制",
			"markdown.copied": "已复制",
			"markdown.codeBlock": "代码块",
			"markdown.wrap": "换行",
			"markdown.unwrap": "不换行",
			"markdown.footnotes": "脚注",
			"feed.empty": "暂无会话",
			"feed.chainCount": "{count} 会话",
			"feed.branchCount": "{count} 分支",
			"micro.back": "返回时间线",
			"micro.windowed": "仅显示附近 ±3 跳（共 {total} 个节点）",
			"micro.exactBridge": "第 {turn} 轮 → {target}",
			"micro.ambiguousBridge": "第 {turn} 轮触发（对应候选后继高亮）",
			"micro.expandTurn": "展开",
			"micro.collapseTurn": "收起",
			"heatmap.dayTitle": "{date} · {count} 会话",
			"drag.dropToLink": "松开建立衔接",
			"drag.pickNode": "拖到目标节点松开",
			"node.scheduled": "定时任务会话",
			"toy.gravityPool": "引力球池",
			"toy.gravityPoolRestore": "倒放归位"
		};
		/** 语种 → 词典（client 注册用；zh 键位为基准）。 */
		const dictionaries = {
			zh,
			en: {
				"panel.title": "Session Timeline",
				"fmt.count": "({count})",
				"guide.description": "Fishbone timeline: sessions alternate above and below a central axis by creation time, joined by handoff/branch lineage links; switch to the all-workspaces canvas (one timeline per workspace on a shared scale), drag nodes to link manually, double-click to open a session",
				"state.loading": "Loading…",
				"state.renderFailed": "Session Timeline failed to render: {message}",
				"error.noSession": "No current session located; cannot determine the workspace",
				"error.requestFailed": "Request failed (network/service unreachable); polling retries automatically",
				"error.opFailed": "Operation failed",
				"error.workspaceMissing": "Workspace {bucket} does not exist (bucket unreadable)",
				"error.locateMissing": "Missing session/workspace parameter",
				"error.sessionNotInBucket": "Session {session} is not in any workspace bucket",
				"error.crossWorkspace": "The two sessions belong to different workspaces; a manual link cannot cross workspaces",
				"error.emptyFromTo": "from/to must not be empty",
				"error.linkSelf": "Cannot link a session to itself",
				"error.notTopLevel": "from/to must be top-level sessions of this workspace",
				"error.nativeHandoff": "These two sessions already have native lineage (handoff); no manual link needed",
				"error.nativeBranch": "These two sessions already have native lineage (branch); no manual link needed",
				"error.storageRead": "Failed to read the link storage file: {message}",
				"error.storageWrite": "Failed to write the link storage file: {message}",
				"error.sessionMissing": "Session {session} does not exist",
				"error.decodeFailed": "Failed to decode the session log",
				"error.parseFailed": "Parsing failed: {message}",
				"error.unknownEndpoint": "Unknown endpoint {method} {path}",
				"msg.linked": "Manual link created",
				"msg.linkDuplicate": "Manual link already exists",
				"msg.unlinked": "Manual link removed",
				"node.hint": "Double-click to switch to this session; drag onto another node to link manually",
				"node.untitled": "(untitled)",
				"node.tag.externalParent": "External parent",
				"header.workspaceTitle": "Which workspace timeline to view",
				"header.workspaceCurrent": "Current session workspace",
				"header.workspaceAll": "All workspaces",
				"header.orderTitle": "Time direction",
				"header.orderOldNew": "Oldest first",
				"header.orderNewOld": "Newest first",
				"header.sortTitle": "Sort by",
				"header.sortCreated": "Creation time",
				"header.sortLast": "Last activity",
				"header.archiveTitle": "Archived session display",
				"header.archiveShowAll": "Show all sessions",
				"header.archiveHide": "Hide archived sessions",
				"header.laneFilter": "Lane filter",
				"header.laneAll": "All",
				"header.laneNone": "None",
				"header.laneOnlyCurrent": "Only current workspace",
				"header.refresh": "Refresh",
				"stats.unreadable": "{count} unreadable logs",
				"stats.building": "Building index {done}/{total}",
				"zoom.out": "Zoom out (10%)",
				"zoom.in": "Zoom in (10%)",
				"zoom.fit": "100% (actual size)",
				"zoom.reset": "Click to reset to 100%",
				"canvas.hint": "Drag empty space to pan · Wheel scrolls up/down · Zoom with −/+ at top left",
				"legend.action.dragNode": "drag onto a node",
				"legend.action.doubleClick": "Double-click",
				"legend.meaning.manual": "link",
				"legend.meaning.switchSession": "open",
				"legend.line.handoff": "handoff chain",
				"legend.line.branch": "branch",
				"legend.line.manual": "manual link",
				"legend.frame.awaitParent": "awaiting parent",
				"legend.frame.awaitChild": "awaiting child",
				"legend.frame.archived": "archived",
				"legend.tag.handoff": "handoff skill called or seeded opening",
				"detail.hint": "Wheel on the frame = previous/next turn · click a turn bar to jump · wheel inside scrolls the conversation",
				"detail.open": "Switch to this session",
				"detail.rangeHint": "created → last activity",
				"detail.forkInferred": "lineage inferred",
				"detail.forkSourceMissing": "source missing",
				"lineage.fromMissing": "parent {id} not in the current view",
				"link.disconnect": "✕",
				"link.disconnectTitle": "Remove this manual link",
				"handoff.count": "handoff × {count}",
				"handoff.seeded": "seeded opening",
				"handoff.hit": "turn {turn} · {time} · #{seq}",
				"handoff.timeUnknown": "time unknown",
				"turns.position": "Turn {turn} / {total}",
				"turns.jump": "Locate",
				"turns.jumpTitle": "Locate this turn in the conversation",
				"turns.suffixHandoff": " · handoff turn",
				"turns.suffixFirst": " · first turn",
				"turns.suffixLast": " · last turn",
				"turns.none": "No conversation turns",
				"turns.barTitle": "Turn {turn}",
				"turns.contentHint": "Scroll up/down to page through the conversation",
				"turns.roleUser": "User",
				"turns.roleAssistant": "Assistant",
				"turns.noUserText": "(no text)",
				"turns.noAssistantReply": "(no assistant reply this turn)",
				"turns.reasoningPrefix": "[reasoning] ",
				"turns.truncated": "… (truncated)",
				"markdown.copy": "Copy",
				"markdown.copied": "Copied",
				"markdown.codeBlock": "Code block",
				"markdown.wrap": "Wrap",
				"markdown.unwrap": "No wrap",
				"markdown.footnotes": "Footnotes",
				"feed.empty": "No sessions",
				"feed.chainCount": "{count} sessions",
				"feed.branchCount": "{count} branches",
				"micro.back": "All sessions",
				"micro.windowed": "Showing ±3 hops ({total} total)",
				"micro.exactBridge": "Turn {turn} → {target}",
				"micro.ambiguousBridge": "Triggered at turn {turn} (candidate successors highlighted)",
				"micro.expandTurn": "Expand",
				"micro.collapseTurn": "Collapse",
				"heatmap.dayTitle": "{date} · {count} sessions",
				"drag.dropToLink": "Drop to link",
				"drag.pickNode": "Drop onto a target session",
				"node.scheduled": "Scheduled task session",
				"toy.gravityPool": "Gravity Pool",
				"toy.gravityPoolRestore": "Rewind"
			},
			ja: {
				"panel.title": "セッションタイムライン",
				"fmt.count": "（{count}）",
				"guide.description": "魚骨タイムライン：セッションを作成時刻順に主軸の上下へ交互に配置し、handoff／分岐の血縁線で接続。「すべてのワークスペース」でワークスペース別の複数タイムライン（共通スケール）に切替、ノードのドラッグで手動接続、ダブルクリックでセッション切替",
				"state.loading": "読み込み中…",
				"state.renderFailed": "セッションタイムラインの描画に失敗しました：{message}",
				"error.noSession": "現在のセッションを特定できず、ワークスペースを確定できません",
				"error.requestFailed": "リクエスト失敗（ネットワーク／サービス到達不可）。ポーリングで自動再試行します",
				"error.opFailed": "操作に失敗しました",
				"error.workspaceMissing": "ワークスペース {bucket} が存在しません（バケット読取不可）",
				"error.locateMissing": "session／workspace パラメータが不足しています",
				"error.sessionNotInBucket": "セッション {session} はどのワークスペースバケットにもありません",
				"error.crossWorkspace": "2 つのセッションは異なるワークスペースに属しているため、手動接続をワークスペース間で付けられません",
				"error.emptyFromTo": "from／to は空にできません",
				"error.linkSelf": "自分自身へは接続できません",
				"error.notTopLevel": "from／to はこのワークスペースのトップレベルセッションである必要があります",
				"error.nativeHandoff": "両セッション間には既にネイティブ血縁（handoff）があるため、手動接続は不要です",
				"error.nativeBranch": "両セッション間には既にネイティブ血縁（分岐）があるため、手動接続は不要です",
				"error.storageRead": "接続ストレージファイルの読取に失敗：{message}",
				"error.storageWrite": "接続ストレージファイルの書込に失敗：{message}",
				"error.sessionMissing": "セッション {session} は存在しません",
				"error.decodeFailed": "セッションログのデコードに失敗しました",
				"error.parseFailed": "解析に失敗：{message}",
				"error.unknownEndpoint": "不明なエンドポイント {method} {path}",
				"msg.linked": "手動接続を確立しました",
				"msg.linkDuplicate": "手動接続は既に存在します",
				"msg.unlinked": "手動接続を解除しました",
				"node.hint": "ダブルクリックでこのセッションへ切替。別ノードへドラッグで手動接続",
				"node.untitled": "（無題）",
				"node.tag.externalParent": "外部親",
				"header.workspaceTitle": "どのワークスペースのタイムラインを表示するか",
				"header.workspaceCurrent": "現在のセッションのワークスペース",
				"header.workspaceAll": "すべてのワークスペース",
				"header.orderTitle": "時間方向",
				"header.orderOldNew": "古い順",
				"header.orderNewOld": "新しい順",
				"header.sortTitle": "並び順",
				"header.sortCreated": "作成時刻",
				"header.sortLast": "最終活動",
				"header.archiveTitle": "アーカイブセッションの表示",
				"header.archiveShowAll": "すべてのセッションを表示",
				"header.archiveHide": "アーカイブを非表示",
				"header.laneFilter": "レーンフィルター",
				"header.laneAll": "すべて選択",
				"header.laneNone": "すべて選択解除",
				"header.laneOnlyCurrent": "現在のワークスペースのみ",
				"header.refresh": "更新",
				"stats.unreadable": "{count} 件のログが読取不可",
				"stats.building": "索引を構築中 {done}/{total}",
				"zoom.out": "縮小（10%）",
				"zoom.in": "拡大（10%）",
				"zoom.fit": "100%（等倍）",
				"zoom.reset": "クリックで 100% に戻す",
				"canvas.hint": "空白部ドラッグ = パン · ホイール = 上下スクロール · 拡大縮小は左上の −/+",
				"legend.action.dragNode": "ノードへドラッグ",
				"legend.action.doubleClick": "ダブルクリック",
				"legend.meaning.manual": "接続",
				"legend.meaning.switchSession": "開く",
				"legend.line.handoff": "handoff 連鎖",
				"legend.line.branch": "分岐",
				"legend.line.manual": "手動接続",
				"legend.frame.awaitParent": "親待ち",
				"legend.frame.awaitChild": "子待ち",
				"legend.frame.archived": "アーカイブ",
				"legend.tag.handoff": "handoff skill 呼び出しまたはシード開始",
				"detail.hint": "外枠ホイール = 前／次のターン · ターンバーをクリックで直接移動 · 内容枠内ホイールで会話を閲覧",
				"detail.open": "このセッションへ切替",
				"detail.rangeHint": "作成 → 最終活動",
				"detail.forkInferred": "血縁は推定",
				"detail.forkSourceMissing": "ソース不明",
				"lineage.fromMissing": "親セッション {id} は現在のビューにない",
				"link.disconnect": "✕",
				"link.disconnectTitle": "この手動接続を解除",
				"handoff.count": "handoff × {count}",
				"handoff.seeded": "シード開始",
				"handoff.hit": "第 {turn} ターン · {time} · #{seq}",
				"handoff.timeUnknown": "時刻不明",
				"turns.position": "第 {turn} ／ {total} ターン",
				"turns.jump": "移動",
				"turns.jumpTitle": "会話内のこのターンへ移動",
				"turns.suffixHandoff": "· handoff 呼び出しターン",
				"turns.suffixFirst": "· 最初のターン",
				"turns.suffixLast": "· 最後のターン",
				"turns.none": "会話ターンなし",
				"turns.barTitle": "第 {turn} ターン",
				"turns.contentHint": "ホイールの上下で会話内容を閲覧",
				"turns.roleUser": "ユーザー",
				"turns.roleAssistant": "アシスタント",
				"turns.noUserText": "（テキストなし）",
				"turns.noAssistantReply": "（このターンのアシスタント返信なし）",
				"turns.reasoningPrefix": "[推論] ",
				"turns.truncated": "…（切り捨て）",
				"markdown.copy": "コピー",
				"markdown.copied": "コピー済み",
				"markdown.codeBlock": "コードブロック",
				"markdown.wrap": "折り返し",
				"markdown.unwrap": "折り返さない",
				"markdown.footnotes": "脚注",
				"feed.empty": "セッションがありません",
				"feed.chainCount": "{count} セッション",
				"feed.branchCount": "{count} 分岐",
				"micro.back": "タイムラインに戻る",
				"micro.windowed": "前後 ±3 ホップを表示（全 {total} ノード）",
				"micro.exactBridge": "第 {turn} ターン → {target}",
				"micro.ambiguousBridge": "第 {turn} ターンで発火（候補の後続を強調表示）",
				"micro.expandTurn": "展開",
				"micro.collapseTurn": "折りたたむ",
				"heatmap.dayTitle": "{date} · {count} セッション",
				"drag.dropToLink": "ドロップして接続",
				"drag.pickNode": "対象のセッション上で離す",
				"node.scheduled": "定期タスクセッション",
				"toy.gravityPool": "グラビティプール",
				"toy.gravityPoolRestore": "巻き戻し"
			},
			es: {
				"panel.title": "Línea temporal de sesiones",
				"fmt.count": " ({count})",
				"guide.description": "Línea temporal en espina de pescado: las sesiones se alternan sobre y bajo un eje central por fecha de creación, unidas por enlaces de linaje handoff/ramificación; cambia al lienzo de todos los espacios de trabajo (una línea temporal por espacio de trabajo con escala compartida), arrastra nodos para enlazar a mano y haz doble clic para abrir una sesión",
				"state.loading": "Cargando…",
				"state.renderFailed": "La línea temporal de sesiones no se pudo dibujar: {message}",
				"error.noSession": "No hay sesión actual localizada; no se puede determinar el espacio de trabajo",
				"error.requestFailed": "Solicitud fallida (red/servicio inaccesible); el sondeo reintenta automáticamente",
				"error.opFailed": "La operación falló",
				"error.workspaceMissing": "El espacio de trabajo {bucket} no existe (depósito ilegible)",
				"error.locateMissing": "Falta el parámetro session/workspace",
				"error.sessionNotInBucket": "La sesión {session} no está en ningún depósito de espacio de trabajo",
				"error.crossWorkspace": "Las dos sesiones pertenecen a espacios de trabajo distintos; el enlace manual no puede cruzar espacios de trabajo",
				"error.emptyFromTo": "from/to no pueden estar vacíos",
				"error.linkSelf": "No se puede enlazar una sesión consigo misma",
				"error.notTopLevel": "from/to deben ser sesiones de nivel superior de este espacio de trabajo",
				"error.nativeHandoff": "Estas dos sesiones ya tienen linaje nativo (handoff); no hace falta un enlace manual",
				"error.nativeBranch": "Estas dos sesiones ya tienen linaje nativo (ramificación); no hace falta un enlace manual",
				"error.storageRead": "Error al leer el archivo de enlaces: {message}",
				"error.storageWrite": "Error al escribir el archivo de enlaces: {message}",
				"error.sessionMissing": "La sesión {session} no existe",
				"error.decodeFailed": "Error al decodificar el registro de la sesión",
				"error.parseFailed": "Error de análisis: {message}",
				"error.unknownEndpoint": "Endpoint desconocido {method} {path}",
				"msg.linked": "Enlace manual creado",
				"msg.linkDuplicate": "El enlace manual ya existe",
				"msg.unlinked": "Enlace manual eliminado",
				"node.hint": "Doble clic para cambiar a esta sesión; arrastra a otro nodo para enlazar a mano",
				"node.untitled": "(sin título)",
				"node.tag.externalParent": "Padre externo",
				"header.workspaceTitle": "Qué línea temporal de espacio de trabajo ver",
				"header.workspaceCurrent": "Espacio de trabajo de la sesión actual",
				"header.workspaceAll": "Todos los espacios de trabajo",
				"header.orderTitle": "Dirección del tiempo",
				"header.orderOldNew": "Del más antiguo al más nuevo",
				"header.orderNewOld": "Del más nuevo al más antiguo",
				"header.sortTitle": "Ordenar por",
				"header.sortCreated": "Fecha de creación",
				"header.sortLast": "Última actividad",
				"header.archiveTitle": "Visualización de sesiones archivadas",
				"header.archiveShowAll": "Mostrar todas las sesiones",
				"header.archiveHide": "Ocultar sesiones archivadas",
				"header.laneFilter": "Filtro de líneas",
				"header.laneAll": "Todas",
				"header.laneNone": "Ninguna",
				"header.laneOnlyCurrent": "Solo el espacio de trabajo actual",
				"header.refresh": "Actualizar",
				"stats.unreadable": "{count} registros ilegibles",
				"stats.building": "Construyendo índice {done}/{total}",
				"zoom.out": "Reducir (10%)",
				"zoom.in": "Ampliar (10%)",
				"zoom.fit": "100% (tamaño real)",
				"zoom.reset": "Clic para volver al 100%",
				"canvas.hint": "Arrastra el espacio vacío para desplazar · La rueda hace scroll · Zoom con −/+ arriba a la izquierda",
				"legend.action.dragNode": "arrastra a un nodo",
				"legend.action.doubleClick": "Doble clic",
				"legend.meaning.manual": "enlazar",
				"legend.meaning.switchSession": "abrir",
				"legend.line.handoff": "cadena handoff",
				"legend.line.branch": "rama",
				"legend.line.manual": "enlace manual",
				"legend.frame.awaitParent": "esperando padre",
				"legend.frame.awaitChild": "esperando hijo",
				"legend.frame.archived": "archivada",
				"legend.tag.handoff": "skill handoff llamada o inicio con semilla",
				"detail.hint": "Rueda en el marco = turno anterior/siguiente · clic en una barra para saltar · rueda dentro para leer la conversación",
				"detail.open": "Cambiar a esta sesión",
				"detail.rangeHint": "creación → última actividad",
				"detail.forkInferred": "linaje inferido",
				"detail.forkSourceMissing": "origen ausente",
				"lineage.fromMissing": "la sesión padre {id} no está en la vista",
				"link.disconnect": "✕",
				"link.disconnectTitle": "Quitar este enlace manual",
				"handoff.count": "handoff × {count}",
				"handoff.seeded": "inicio con semilla",
				"handoff.hit": "turno {turn} · {time} · #{seq}",
				"handoff.timeUnknown": "hora desconocida",
				"turns.position": "Turno {turn} / {total}",
				"turns.jump": "Ir",
				"turns.jumpTitle": "Ir a este turno en la conversación",
				"turns.suffixHandoff": " · turno handoff",
				"turns.suffixFirst": " · primer turno",
				"turns.suffixLast": " · último turno",
				"turns.none": "Sin turnos de conversación",
				"turns.barTitle": "Turno {turn}",
				"turns.contentHint": "Rueda arriba/abajo para hojear la conversación",
				"turns.roleUser": "Usuario",
				"turns.roleAssistant": "Asistente",
				"turns.noUserText": "(sin texto)",
				"turns.noAssistantReply": "(sin respuesta del asistente en este turno)",
				"turns.reasoningPrefix": "[razonamiento] ",
				"turns.truncated": "… (recortado)",
				"markdown.copy": "Copiar",
				"markdown.copied": "Copiado",
				"markdown.codeBlock": "Bloque de código",
				"markdown.wrap": "Ajustar",
				"markdown.unwrap": "Sin ajuste",
				"markdown.footnotes": "Notas al pie",
				"feed.empty": "Sin sesiones",
				"feed.chainCount": "{count} sesiones",
				"feed.branchCount": "{count} ramas",
				"micro.back": "Todas las sesiones",
				"micro.windowed": "Mostrando ±3 saltos ({total} en total)",
				"micro.exactBridge": "Turno {turn} → {target}",
				"micro.ambiguousBridge": "Activado en el turno {turn} (sucesores candidatos resaltados)",
				"micro.expandTurn": "Expandir",
				"micro.collapseTurn": "Contraer",
				"heatmap.dayTitle": "{date} · {count} sesiones",
				"drag.dropToLink": "Soltar para enlazar",
				"drag.pickNode": "Suelta sobre la sesión destino",
				"node.scheduled": "Sesión programada",
				"toy.gravityPool": "Piscina Gravitatoria",
				"toy.gravityPoolRestore": "Rebobinar"
			},
			fr: {
				"panel.title": "Chronologie des sessions",
				"fmt.count": " ({count})",
				"guide.description": "Chronologie en arête de poisson : les sessions se répartissent au-dessus et en dessous de l’axe central par date de création, reliées par les liens de filiation handoff/branche ; basculez vers la toile de tous les espaces de travail (une chronologie par espace de travail sur une échelle partagée), faites glisser les nœuds pour lier manuellement, double-cliquez pour ouvrir une session",
				"state.loading": "Chargement…",
				"state.renderFailed": "Échec du rendu de la chronologie des sessions : {message}",
				"error.noSession": "Aucune session courante localisée ; impossible de déterminer l’espace de travail",
				"error.requestFailed": "Requête échouée (réseau/service injoignable) ; la relance automatique continue",
				"error.opFailed": "L’opération a échoué",
				"error.workspaceMissing": "L’espace de travail {bucket} n’existe pas (conteneur illisible)",
				"error.locateMissing": "Paramètre session/workspace manquant",
				"error.sessionNotInBucket": "La session {session} n’est dans aucun conteneur d’espace de travail",
				"error.crossWorkspace": "Les deux sessions appartiennent à des espaces de travail différents ; un lien manuel ne peut pas traverser les espaces de travail",
				"error.emptyFromTo": "from/to ne doivent pas être vides",
				"error.linkSelf": "Impossible de lier une session à elle-même",
				"error.notTopLevel": "from/to doivent être des sessions de premier niveau de cet espace de travail",
				"error.nativeHandoff": "Ces deux sessions ont déjà un lien natif (handoff) ; aucun lien manuel nécessaire",
				"error.nativeBranch": "Ces deux sessions ont déjà un lien natif (branche) ; aucun lien manuel nécessaire",
				"error.storageRead": "Échec de lecture du fichier de liens : {message}",
				"error.storageWrite": "Échec d’écriture du fichier de liens : {message}",
				"error.sessionMissing": "La session {session} n’existe pas",
				"error.decodeFailed": "Échec du décodage du journal de session",
				"error.parseFailed": "Échec de l’analyse : {message}",
				"error.unknownEndpoint": "Point de terminaison inconnu {method} {path}",
				"msg.linked": "Lien manuel créé",
				"msg.linkDuplicate": "Le lien manuel existe déjà",
				"msg.unlinked": "Lien manuel supprimé",
				"node.hint": "Double-clic pour passer à cette session ; glissez vers un autre nœud pour lier manuellement",
				"node.untitled": "(sans titre)",
				"node.tag.externalParent": "Parent externe",
				"header.workspaceTitle": "Quelle chronologie d’espace de travail afficher",
				"header.workspaceCurrent": "Espace de travail de la session courante",
				"header.workspaceAll": "Tous les espaces de travail",
				"header.orderTitle": "Sens du temps",
				"header.orderOldNew": "Du plus ancien au plus récent",
				"header.orderNewOld": "Du plus récent au plus ancien",
				"header.sortTitle": "Trier par",
				"header.sortCreated": "Date de création",
				"header.sortLast": "Dernière activité",
				"header.archiveTitle": "Affichage des sessions archivées",
				"header.archiveShowAll": "Afficher toutes les sessions",
				"header.archiveHide": "Masquer les sessions archivées",
				"header.laneFilter": "Filtre de lignes",
				"header.laneAll": "Toutes",
				"header.laneNone": "Aucune",
				"header.laneOnlyCurrent": "Seulement l’espace de travail courant",
				"header.refresh": "Actualiser",
				"stats.unreadable": "{count} journaux illisibles",
				"stats.building": "Construction de l’index {done}/{total}",
				"zoom.out": "Réduire (10 %)",
				"zoom.in": "Agrandir (10 %)",
				"zoom.fit": "100 % (taille réelle)",
				"zoom.reset": "Cliquer pour revenir à 100 %",
				"canvas.hint": "Glisser le vide pour déplacer · Molette = défilement vertical · Zoom via −/+ en haut à gauche",
				"legend.action.dragNode": "glisser sur un nœud",
				"legend.action.doubleClick": "Double-clic",
				"legend.meaning.manual": "lier",
				"legend.meaning.switchSession": "ouvrir",
				"legend.line.handoff": "chaîne handoff",
				"legend.line.branch": "branche",
				"legend.line.manual": "lien manuel",
				"legend.frame.awaitParent": "parent attendu",
				"legend.frame.awaitChild": "enfant attendu",
				"legend.frame.archived": "archivée",
				"legend.tag.handoff": "skill handoff appelé ou départ par graine",
				"detail.hint": "Molette sur le cadre = tour précédent/suivant · cliquez une barre pour y aller · molette intérieure pour lire la conversation",
				"detail.open": "Passer à cette session",
				"detail.rangeHint": "création → dernière activité",
				"detail.forkInferred": "lignée déduite",
				"detail.forkSourceMissing": "source introuvable",
				"lineage.fromMissing": "la session parente {id} n’est pas dans la vue",
				"link.disconnect": "✕",
				"link.disconnectTitle": "Supprimer ce lien manuel",
				"handoff.count": "handoff × {count}",
				"handoff.seeded": "départ par graine",
				"handoff.hit": "tour {turn} · {time} · nº {seq}",
				"handoff.timeUnknown": "heure inconnue",
				"turns.position": "Tour {turn} / {total}",
				"turns.jump": "Aller",
				"turns.jumpTitle": "Aller à ce tour dans la conversation",
				"turns.suffixHandoff": " · tour handoff",
				"turns.suffixFirst": " · premier tour",
				"turns.suffixLast": " · dernier tour",
				"turns.none": "Aucun tour de conversation",
				"turns.barTitle": "Tour {turn}",
				"turns.contentHint": "Molette haut/bas pour feuilleter la conversation",
				"turns.roleUser": "Utilisateur",
				"turns.roleAssistant": "Assistant",
				"turns.noUserText": "(aucun texte)",
				"turns.noAssistantReply": "(pas de réponse de l’assistant à ce tour)",
				"turns.reasoningPrefix": "[raisonnement] ",
				"turns.truncated": "… (tronqué)",
				"markdown.copy": "Copier",
				"markdown.copied": "Copié",
				"markdown.codeBlock": "Bloc de code",
				"markdown.wrap": "Retour à la ligne",
				"markdown.unwrap": "Sans retour",
				"markdown.footnotes": "Notes de bas de page",
				"feed.empty": "Aucune session",
				"feed.chainCount": "{count} sessions",
				"feed.branchCount": "{count} branches",
				"micro.back": "Toutes les sessions",
				"micro.windowed": "Affichage ±3 sauts ({total} au total)",
				"micro.exactBridge": "Tour {turn} → {target}",
				"micro.ambiguousBridge": "Déclenché au tour {turn} (successeurs candidats mis en évidence)",
				"micro.expandTurn": "Déplier",
				"micro.collapseTurn": "Replier",
				"heatmap.dayTitle": "{date} · {count} sessions",
				"drag.dropToLink": "Relâcher pour lier",
				"drag.pickNode": "Déposez sur la session cible",
				"node.scheduled": "Session planifiée",
				"toy.gravityPool": "Bassin de Gravité",
				"toy.gravityPoolRestore": "Rembobiner"
			},
			de: {
				"panel.title": "Sitzungs-Timeline",
				"fmt.count": " ({count})",
				"guide.description": "Grätendiagramm: Sitzungen liegen abwechselnd ober- und unterhalb der Mittelachse, geordnet nach Erstellungszeit, verbunden durch Handoff-/Branch-Herkunftslinien; zur Alle-Arbeitsbereiche-Leinwand wechseln (eine Timeline pro Arbeitsbereich auf gemeinsamer Skala), Knoten zum manuellen Verknüpfen ziehen, Doppelklick öffnet eine Sitzung",
				"state.loading": "Wird geladen…",
				"state.renderFailed": "Sitzungs-Timeline konnte nicht gerendert werden: {message}",
				"error.noSession": "Keine aktuelle Sitzung ermittelbar; Arbeitsbereich kann nicht bestimmt werden",
				"error.requestFailed": "Anfrage fehlgeschlagen (Netzwerk/Dienst nicht erreichbar); Abfrage wiederholt sich automatisch",
				"error.opFailed": "Vorgang fehlgeschlagen",
				"error.workspaceMissing": "Arbeitsbereich {bucket} existiert nicht (Bucket nicht lesbar)",
				"error.locateMissing": "Parameter session/workspace fehlt",
				"error.sessionNotInBucket": "Sitzung {session} liegt in keinem Arbeitsbereich-Bucket",
				"error.crossWorkspace": "Die beiden Sitzungen gehören zu verschiedenen Arbeitsbereichen; eine manuelle Verknüpfung kann Arbeitsbereiche nicht überschreiten",
				"error.emptyFromTo": "from/to dürfen nicht leer sein",
				"error.linkSelf": "Eine Sitzung kann nicht mit sich selbst verknüpft werden",
				"error.notTopLevel": "from/to müssen Sitzungen der obersten Ebene dieses Arbeitsbereichs sein",
				"error.nativeHandoff": "Diese beiden Sitzungen haben bereits native Herkunft (Handoff); keine manuelle Verknüpfung nötig",
				"error.nativeBranch": "Diese beiden Sitzungen haben bereits native Herkunft (Branch); keine manuelle Verknüpfung nötig",
				"error.storageRead": "Verknüpfungsdatei konnte nicht gelesen werden: {message}",
				"error.storageWrite": "Verknüpfungsdatei konnte nicht geschrieben werden: {message}",
				"error.sessionMissing": "Sitzung {session} existiert nicht",
				"error.decodeFailed": "Sitzungsprotokoll konnte nicht dekodiert werden",
				"error.parseFailed": "Auswertung fehlgeschlagen: {message}",
				"error.unknownEndpoint": "Unbekannter Endpunkt {method} {path}",
				"msg.linked": "Manuelle Verknüpfung erstellt",
				"msg.linkDuplicate": "Manuelle Verknüpfung existiert bereits",
				"msg.unlinked": "Manuelle Verknüpfung gelöst",
				"node.hint": "Doppelklick wechselt zu dieser Sitzung; auf einen anderen Knoten ziehen erstellt eine manuelle Verknüpfung",
				"node.untitled": "(ohne Titel)",
				"node.tag.externalParent": "Externes Elternteil",
				"header.workspaceTitle": "Welche Arbeitsbereich-Timeline angezeigt wird",
				"header.workspaceCurrent": "Arbeitsbereich der aktuellen Sitzung",
				"header.workspaceAll": "Alle Arbeitsbereiche",
				"header.orderTitle": "Zeitrichtung",
				"header.orderOldNew": "Älteste zuerst",
				"header.orderNewOld": "Neueste zuerst",
				"header.sortTitle": "Sortieren nach",
				"header.sortCreated": "Erstellungszeit",
				"header.sortLast": "Letzte Aktivität",
				"header.archiveTitle": "Anzeige archivierter Sitzungen",
				"header.archiveShowAll": "Alle Sitzungen anzeigen",
				"header.archiveHide": "Archivierte Sitzungen ausblenden",
				"header.laneFilter": "Spurfilter",
				"header.laneAll": "Alle",
				"header.laneNone": "Keine",
				"header.laneOnlyCurrent": "Nur aktueller Arbeitsbereich",
				"header.refresh": "Aktualisieren",
				"stats.unreadable": "{count} Protokolle nicht lesbar",
				"stats.building": "Index wird erstellt {done}/{total}",
				"zoom.out": "Verkleinern (10 %)",
				"zoom.in": "Vergrößern (10 %)",
				"zoom.fit": "100 % (Originalgröße)",
				"zoom.reset": "Klicken setzt auf 100 % zurück",
				"canvas.hint": "Leere Stelle ziehen = verschieben · Rad = auf/ab scrollen · Zoom nur über −/+ oben links",
				"legend.action.dragNode": "auf einen Knoten ziehen",
				"legend.action.doubleClick": "Doppelklick",
				"legend.meaning.manual": "verknüpfen",
				"legend.meaning.switchSession": "öffnen",
				"legend.line.handoff": "Handoff-Kette",
				"legend.line.branch": "Zweig",
				"legend.line.manual": "manuelle Verknüpfung",
				"legend.frame.awaitParent": "wartet auf Eltern",
				"legend.frame.awaitChild": "wartet auf Nachfolger",
				"legend.frame.archived": "archiviert",
				"legend.tag.handoff": "Handoff-Skill aufgerufen oder Seed-Start",
				"detail.hint": "Rad am Rahmen = vorheriger/nächster Zug · Zugbalken anklicken zum Springen · Rad im Inhaltsrahmen blättert die Unterhaltung",
				"detail.open": "Zu dieser Sitzung wechseln",
				"detail.rangeHint": "Erstellung → letzte Aktivität",
				"detail.forkInferred": "Herkunft abgeleitet",
				"detail.forkSourceMissing": "Quelle fehlt",
				"lineage.fromMissing": "Elternsitzung {id} nicht in der Ansicht",
				"link.disconnect": "✕",
				"link.disconnectTitle": "Diese manuelle Verknüpfung lösen",
				"handoff.count": "handoff × {count}",
				"handoff.seeded": "Seed-Start",
				"handoff.hit": "Zug {turn} · {time} · Nr. {seq}",
				"handoff.timeUnknown": "Zeit unbekannt",
				"turns.position": "Zug {turn} / {total}",
				"turns.jump": "Springen",
				"turns.jumpTitle": "Zu diesem Turn im Gespräch springen",
				"turns.suffixHandoff": " · Handoff-Zug",
				"turns.suffixFirst": " · erster Zug",
				"turns.suffixLast": " · letzter Zug",
				"turns.none": "Keine Gesprächszüge",
				"turns.barTitle": "Zug {turn}",
				"turns.contentHint": "Mit dem Rad auf/ab durch die Unterhaltung blättern",
				"turns.roleUser": "Nutzer",
				"turns.roleAssistant": "Assistent",
				"turns.noUserText": "(kein Text)",
				"turns.noAssistantReply": "(keine Assistenten-Antwort in diesem Zug)",
				"turns.reasoningPrefix": "[Überlegung] ",
				"turns.truncated": "… (gekürzt)",
				"markdown.copy": "Kopieren",
				"markdown.copied": "Kopiert",
				"markdown.codeBlock": "Codeblock",
				"markdown.wrap": "Umbruch",
				"markdown.unwrap": "Kein Umbruch",
				"markdown.footnotes": "Fußnoten",
				"feed.empty": "Keine Sitzungen",
				"feed.chainCount": "{count} Sitzungen",
				"feed.branchCount": "{count} Zweige",
				"micro.back": "Alle Sitzungen",
				"micro.windowed": "Zeige ±3 Hops ({total} gesamt)",
				"micro.exactBridge": "Zug {turn} → {target}",
				"micro.ambiguousBridge": "Ausgelöst in Zug {turn} (mögliche Nachfolger hervorgehoben)",
				"micro.expandTurn": "Ausklappen",
				"micro.collapseTurn": "Einklappen",
				"heatmap.dayTitle": "{date} · {count} Sitzungen",
				"drag.dropToLink": "Zum Verknüpfen loslassen",
				"drag.pickNode": "Auf Zielsitzung ablegen",
				"node.scheduled": "Geplante Sitzung",
				"toy.gravityPool": "Schwerkraft-Pool",
				"toy.gravityPoolRestore": "Zurückspulen"
			},
			ru: {
				"panel.title": "Хронология сессий",
				"fmt.count": " ({count})",
				"guide.description": "Диаграмма «рыбья кость»: сессии чередуются выше и ниже центральной оси по времени создания, связаны линиями происхождения handoff/ветвления; переключайтесь на полотно всех рабочих пространств (по одной хронологии на рабочее пространство с общей шкалой), перетаскивайте узлы для ручной связи, двойной щелчок открывает сессию",
				"state.loading": "Загрузка…",
				"state.renderFailed": "Не удалось отрисовать хронологию сессий: {message}",
				"error.noSession": "Текущая сессия не определена; невозможно определить рабочее пространство",
				"error.requestFailed": "Запрос не удался (сеть/сервис недоступны); опрос повторится автоматически",
				"error.opFailed": "Операция не удалась",
				"error.workspaceMissing": "Рабочее пространство {bucket} не существует (контейнер не читается)",
				"error.locateMissing": "Отсутствует параметр session/workspace",
				"error.sessionNotInBucket": "Сессия {session} не найдена ни в одном контейнере рабочих пространств",
				"error.crossWorkspace": "Две сессии принадлежат разным рабочим пространствам; ручная связь не может пересекать рабочие пространства",
				"error.emptyFromTo": "from/to не могут быть пустыми",
				"error.linkSelf": "Нельзя связать сессию с самой собой",
				"error.notTopLevel": "from/to должны быть сессиями верхнего уровня этого рабочего пространства",
				"error.nativeHandoff": "Между этими сессиями уже есть встроенная связь (handoff); ручная связь не нужна",
				"error.nativeBranch": "Между этими сессиями уже есть встроенная связь (ветвление); ручная связь не нужна",
				"error.storageRead": "Не удалось прочитать файл связей: {message}",
				"error.storageWrite": "Не удалось записать файл связей: {message}",
				"error.sessionMissing": "Сессия {session} не существует",
				"error.decodeFailed": "Не удалось декодировать журнал сессии",
				"error.parseFailed": "Ошибка разбора: {message}",
				"error.unknownEndpoint": "Неизвестная конечная точка {method} {path}",
				"msg.linked": "Ручная связь создана",
				"msg.linkDuplicate": "Ручная связь уже существует",
				"msg.unlinked": "Ручная связь удалена",
				"node.hint": "Двойной щелчок — перейти к этой сессии; перетащите на другой узел, чтобы связать вручную",
				"node.untitled": "(без названия)",
				"node.tag.externalParent": "Внешний родитель",
				"header.workspaceTitle": "Какую хронологию рабочего пространства показывать",
				"header.workspaceCurrent": "Рабочее пространство текущей сессии",
				"header.workspaceAll": "Все рабочие пространства",
				"header.orderTitle": "Направление времени",
				"header.orderOldNew": "Сначала старые",
				"header.orderNewOld": "Сначала новые",
				"header.sortTitle": "Сортировка",
				"header.sortCreated": "Время создания",
				"header.sortLast": "Последняя активность",
				"header.archiveTitle": "Показ архивных сессий",
				"header.archiveShowAll": "Показать все сессии",
				"header.archiveHide": "Скрыть архивные сессии",
				"header.laneFilter": "Фильтр линий",
				"header.laneAll": "Все",
				"header.laneNone": "Ни одной",
				"header.laneOnlyCurrent": "Только текущее пространство",
				"header.refresh": "Обновить",
				"stats.unreadable": "{count} журналов не читаются",
				"stats.building": "Построение индекса {done}/{total}",
				"zoom.out": "Уменьшить (10 %)",
				"zoom.in": "Увеличить (10 %)",
				"zoom.fit": "100 % (исходный масштаб)",
				"zoom.reset": "Щелчок сбрасывает на 100 %",
				"canvas.hint": "Перетащите пустое место = сдвиг · Колесо = прокрутка · Масштаб только через −/+ слева вверху",
				"legend.action.dragNode": "перетащить на узел",
				"legend.action.doubleClick": "Двойной щелчок",
				"legend.meaning.manual": "связать",
				"legend.meaning.switchSession": "открыть",
				"legend.line.handoff": "цепочка handoff",
				"legend.line.branch": "ветвление",
				"legend.line.manual": "ручная связь",
				"legend.frame.awaitParent": "ждёт родителя",
				"legend.frame.awaitChild": "ждёт потомка",
				"legend.frame.archived": "в архиве",
				"legend.tag.handoff": "вызывался skill handoff или старт с затравки",
				"detail.hint": "Колесо на рамке = предыдущий/следующий ход · щелчок по полосе хода — переход · колесо внутри листает диалог",
				"detail.open": "Перейти к этой сессии",
				"detail.rangeHint": "создание → последняя активность",
				"detail.forkInferred": "происхождение выведено",
				"detail.forkSourceMissing": "источник не найден",
				"lineage.fromMissing": "родительская сессия {id} не в текущем виде",
				"link.disconnect": "✕",
				"link.disconnectTitle": "Убрать эту ручную связь",
				"handoff.count": "handoff × {count}",
				"handoff.seeded": "старт с затравки",
				"handoff.hit": "ход {turn} · {time} · #{seq}",
				"handoff.timeUnknown": "время неизвестно",
				"turns.position": "Ход {turn} / {total}",
				"turns.jump": "Перейти",
				"turns.jumpTitle": "Перейти к этому ходу в диалоге",
				"turns.suffixHandoff": " · ход handoff",
				"turns.suffixFirst": " · первый ход",
				"turns.suffixLast": " · последний ход",
				"turns.none": "Нет ходов диалога",
				"turns.barTitle": "Ход {turn}",
				"turns.contentHint": "Колесо вверх/вниз листает содержимое диалога",
				"turns.roleUser": "Пользователь",
				"turns.roleAssistant": "Ассистент",
				"turns.noUserText": "(нет текста)",
				"turns.noAssistantReply": "(нет ответа ассистента в этом ходе)",
				"turns.reasoningPrefix": "[рассуждение] ",
				"turns.truncated": "… (обрезано)",
				"markdown.copy": "Копировать",
				"markdown.copied": "Скопировано",
				"markdown.codeBlock": "Блок кода",
				"markdown.wrap": "Перенос",
				"markdown.unwrap": "Без переноса",
				"markdown.footnotes": "Сноски",
				"feed.empty": "Нет сессий",
				"feed.chainCount": "{count} сессий",
				"feed.branchCount": "{count} ветвей",
				"micro.back": "Ко всем сессиям",
				"micro.windowed": "Показано ±3 шага (всего {total})",
				"micro.exactBridge": "Ход {turn} → {target}",
				"micro.ambiguousBridge": "Вызвано на ходе {turn} (подсвечены возможные потомки)",
				"micro.expandTurn": "Развернуть",
				"micro.collapseTurn": "Свернуть",
				"heatmap.dayTitle": "{date} · {count} сессий",
				"drag.dropToLink": "Отпустите для связи",
				"drag.pickNode": "Перетащите на целевую сессию",
				"node.scheduled": "Запланированная сессия",
				"toy.gravityPool": "Гравитационный пул",
				"toy.gravityPoolRestore": "Перемотать назад"
			},
			pt: {
				"panel.title": "Linha do tempo de sessões",
				"fmt.count": " ({count})",
				"guide.description": "Linha do tempo em espinha de peixe: as sessões se alternam acima e abaixo do eixo central pela hora de criação, unidas por vínculos de linhagem handoff/ramificação; mude para a tela de todos os espaços de trabalho (uma linha temporal por espaço de trabalho numa escala partilhada), arraste nós para vincular manualmente, clique duas vezes para abrir uma sessão",
				"state.loading": "Carregando…",
				"state.renderFailed": "Falha ao renderizar a linha do tempo de sessões: {message}",
				"error.noSession": "Nenhuma sessão atual localizada; não é possível determinar o espaço de trabalho",
				"error.requestFailed": "Falha na solicitação (rede/serviço inacessível); a sondagem tenta de novo automaticamente",
				"error.opFailed": "A operação falhou",
				"error.workspaceMissing": "O espaço de trabalho {bucket} não existe (repositório ilegível)",
				"error.locateMissing": "Falta o parâmetro session/workspace",
				"error.sessionNotInBucket": "A sessão {session} não está em nenhum repositório de espaço de trabalho",
				"error.crossWorkspace": "As duas sessões pertencem a espaços de trabalho diferentes; o link manual não pode cruzar espaços de trabalho",
				"error.emptyFromTo": "from/to não podem ficar vazios",
				"error.linkSelf": "Não é possível vincular uma sessão a ela mesma",
				"error.notTopLevel": "from/to devem ser sessões de nível superior deste espaço de trabalho",
				"error.nativeHandoff": "Estas duas sessões já têm linhagem nativa (handoff); não é preciso vínculo manual",
				"error.nativeBranch": "Estas duas sessões já têm linhagem nativa (ramificação); não é preciso vínculo manual",
				"error.storageRead": "Falha ao ler o arquivo de vínculos: {message}",
				"error.storageWrite": "Falha ao gravar o arquivo de vínculos: {message}",
				"error.sessionMissing": "A sessão {session} não existe",
				"error.decodeFailed": "Falha ao decodificar o registro da sessão",
				"error.parseFailed": "Falha na análise: {message}",
				"error.unknownEndpoint": "Endpoint desconhecido {method} {path}",
				"msg.linked": "Vínculo manual criado",
				"msg.linkDuplicate": "O vínculo manual já existe",
				"msg.unlinked": "Vínculo manual removido",
				"node.hint": "Clique duas vezes para trocar para esta sessão; arraste até outro nó para vincular manualmente",
				"node.untitled": "(sem título)",
				"node.tag.externalParent": "Pai externo",
				"header.workspaceTitle": "Qual linha do tempo de espaço de trabalho ver",
				"header.workspaceCurrent": "Espaço de trabalho da sessão atual",
				"header.workspaceAll": "Todos os espaços de trabalho",
				"header.orderTitle": "Direção do tempo",
				"header.orderOldNew": "Do mais antigo ao mais novo",
				"header.orderNewOld": "Do mais novo ao mais antigo",
				"header.sortTitle": "Ordenar por",
				"header.sortCreated": "Hora de criação",
				"header.sortLast": "Última atividade",
				"header.archiveTitle": "Exibição de sessões arquivadas",
				"header.archiveShowAll": "Mostrar todas as sessões",
				"header.archiveHide": "Ocultar sessões arquivadas",
				"header.laneFilter": "Filtro de linhas",
				"header.laneAll": "Todas",
				"header.laneNone": "Nenhuma",
				"header.laneOnlyCurrent": "Somente o espaço de trabalho atual",
				"header.refresh": "Atualizar",
				"stats.unreadable": "{count} registros ilegíveis",
				"stats.building": "Construindo índice {done}/{total}",
				"zoom.out": "Reduzir (10%)",
				"zoom.in": "Ampliar (10%)",
				"zoom.fit": "100% (tamanho real)",
				"zoom.reset": "Clique para voltar a 100%",
				"canvas.hint": "Arraste o espaço vazio para mover · Roda = rolagem vertical · Zoom com −/+ no canto superior esquerdo",
				"legend.action.dragNode": "arraste até um nó",
				"legend.action.doubleClick": "Clique duplo",
				"legend.meaning.manual": "vincular",
				"legend.meaning.switchSession": "abrir",
				"legend.line.handoff": "cadeia handoff",
				"legend.line.branch": "ramificação",
				"legend.line.manual": "vínculo manual",
				"legend.frame.awaitParent": "aguardando pai",
				"legend.frame.awaitChild": "aguardando filho",
				"legend.frame.archived": "arquivada",
				"legend.tag.handoff": "skill handoff chamada ou início com semente",
				"detail.hint": "Roda na moldura = turno anterior/próximo · clique numa barra para ir direto · roda dentro rola a conversa",
				"detail.open": "Trocar para esta sessão",
				"detail.rangeHint": "criação → última atividade",
				"detail.forkInferred": "linhagem inferida",
				"detail.forkSourceMissing": "origem ausente",
				"lineage.fromMissing": "a sessão pai {id} não está na visão",
				"link.disconnect": "✕",
				"link.disconnectTitle": "Remover este vínculo manual",
				"handoff.count": "handoff × {count}",
				"handoff.seeded": "início com semente",
				"handoff.hit": "turno {turn} · {time} · nº {seq}",
				"handoff.timeUnknown": "hora desconhecida",
				"turns.position": "Turno {turn} / {total}",
				"turns.jump": "Ir",
				"turns.jumpTitle": "Ir para este turno na conversa",
				"turns.suffixHandoff": " · turno handoff",
				"turns.suffixFirst": " · primeiro turno",
				"turns.suffixLast": " · último turno",
				"turns.none": "Sem turnos de conversa",
				"turns.barTitle": "Turno {turn}",
				"turns.contentHint": "Rode para cima/baixo para folhear a conversa",
				"turns.roleUser": "Usuário",
				"turns.roleAssistant": "Assistente",
				"turns.noUserText": "(sem texto)",
				"turns.noAssistantReply": "(sem resposta do assistente neste turno)",
				"turns.reasoningPrefix": "[raciocínio] ",
				"turns.truncated": "… (truncado)",
				"markdown.copy": "Copiar",
				"markdown.copied": "Copiado",
				"markdown.codeBlock": "Bloco de código",
				"markdown.wrap": "Quebrar",
				"markdown.unwrap": "Sem quebra",
				"markdown.footnotes": "Notas de rodapé",
				"feed.empty": "Nenhuma sessão",
				"feed.chainCount": "{count} sessões",
				"feed.branchCount": "{count} ramos",
				"micro.back": "Todas as sessões",
				"micro.windowed": "Mostrando ±3 saltos ({total} no total)",
				"micro.exactBridge": "Turno {turn} → {target}",
				"micro.ambiguousBridge": "Acionado no turno {turn} (sucessores candidatos destacados)",
				"micro.expandTurn": "Expandir",
				"micro.collapseTurn": "Recolher",
				"heatmap.dayTitle": "{date} · {count} sessões",
				"drag.dropToLink": "Solte para vincular",
				"drag.pickNode": "Solte sobre a sessão de destino",
				"node.scheduled": "Sessão agendada",
				"toy.gravityPool": "Piscina Gravitacional",
				"toy.gravityPoolRestore": "Rebobinar"
			}
		};
		//#endregion
		//#region src/client/micro-view.ts
		const { useCallback: useCallback$1, useEffect: useEffect$1, useMemo: useMemo$1, useState: useState$1 } = React;
		function nodeBorderColor(n, isSelected, isBridged, degIn, degOut) {
			if (isSelected) return ACCENT;
			if (isBridged) return LAST_NUDGE;
			if (n.handoffFirst && degIn === 0) return FIRST_NUDGE;
			if (n.handoffUsed && degOut === 0) return LAST_NUDGE;
			return "var(--dsw-alias-border-l2, rgba(128,128,128,0.35))";
		}
		function MicroView(props) {
			const { group, initialFocusId, sessionId, workspace, busy, t, ctx, openSession, onLink, onUnlink, onBack } = props;
			const mdLabels = useMemo$1(() => markdownLabelsOf(t), [t]);
			const dragLink = useDragLink({
				disabled: busy,
				onLink
			});
			const [selectedId, setSelectedId] = useState$1(initialFocusId);
			useEffect$1(() => {
				setSelectedId(initialFocusId);
			}, [group.id, initialFocusId]);
			const byId = useMemo$1(() => new Map(group.nodes.map((n) => [n.id, n])), [group.nodes]);
			const sel = byId.get(selectedId) ?? group.head;
			const degree = useMemo$1(() => lineageDegrees(group.edges, group.manualLinks), [group.edges, group.manualLinks]);
			const forkChild = useCallback$1((id) => byId.get(id)?.forkMarkerSeq != null, [byId]);
			const subLayout = useMemo$1(() => computeSubgraphLayout(group.nodes, group.edges, group.manualLinks, sel.id), [
				group.nodes,
				group.edges,
				group.manualLinks,
				sel.id
			]);
			const [selTurn, setSelTurn] = useState$1(1);
			const [hoveredTurn, setHoveredTurn] = useState$1(null);
			const [dialogOpen, setDialogOpen] = useState$1(true);
			const [turnsData, setTurnsData] = useState$1(null);
			const [fetchedTurns, setFetchedTurns] = useState$1(/* @__PURE__ */ new Map());
			const [turnsEpoch, setTurnsEpoch] = useState$1(0);
			useEffect$1(() => {
				setTurnsData(null);
				setFetchedTurns(/* @__PURE__ */ new Map());
				setSelTurn(1);
				setHoveredTurn(null);
			}, [sel.id, workspace]);
			useEffect$1(() => {
				const q = new URLSearchParams({ session: sel.id });
				if (workspace !== void 0) q.set("workspace", workspace);
				const ctrl = new AbortController();
				const tid = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
				fetch("/session-timeline/api/turns?" + q.toString(), { signal: ctrl.signal }).then((r) => r.json()).then((d) => {
					if (d?.ok === true) setTurnsData({
						turns: d.turns ?? 0,
						turnSeqs: d.turnSeqs,
						first: d.first,
						last: d.last,
						handoffTurns: d.handoffTurns ?? []
					});
				}).catch(() => {}).finally(() => clearTimeout(tid));
				return () => {
					ctrl.abort();
					clearTimeout(tid);
				};
			}, [
				sel.id,
				workspace,
				turnsEpoch
			]);
			const isCurrentSession = sessionId !== void 0 && sel.id === sessionId;
			const [outline, setOutline] = useState$1(null);
			useEffect$1(() => {
				setOutline(null);
				if (!isCurrentSession || sessionId === void 0 || ctx?.get === void 0) return;
				let face;
				try {
					face = ctx.get("sessions")?.binding?.(sessionId)?.session.projections.faceOf("turnOutline");
				} catch {
					face = void 0;
				}
				if (face === void 0) return;
				const read = () => {
					const value = face.getSnapshot();
					setOutline(Array.isArray(value) ? value : null);
				};
				read();
				return face.subscribe(read);
			}, [
				isCurrentSession,
				sessionId,
				ctx
			]);
			useEffect$1(() => {
				if (!isCurrentSession || outline === null) return;
				const known = turnsData?.turns ?? 0;
				if (outline.length > known) setTurnsEpoch((e) => e + 1);
			}, [
				outline,
				isCurrentSession,
				turnsData?.turns
			]);
			const turnContent = (turn) => {
				if (turnsData === null || turn < 1 || turn > turnsData.turns) return void 0;
				if (turn === 1) return turnsData.first;
				if (turn === turnsData.turns) return turnsData.last;
				const ht = (turnsData.handoffTurns ?? []).find((x) => x.turn === turn);
				if (ht !== void 0) return ht;
				return fetchedTurns.get(turn);
			};
			const fetchTurn = (turn) => {
				if (fetchedTurns.has(turn)) return;
				const q = new URLSearchParams({
					session: sel.id,
					turn: String(turn)
				});
				if (workspace !== void 0) q.set("workspace", workspace);
				const ctrl = new AbortController();
				const tid = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
				fetch("/session-timeline/api/turns?" + q.toString(), { signal: ctrl.signal }).then((r) => r.json()).then((d) => {
					if (d?.ok === true && d.data !== void 0) setFetchedTurns((prev) => {
						const next = new Map(prev);
						next.set(turn, d.data);
						return next;
					});
				}).catch(() => {}).finally(() => clearTimeout(tid));
			};
			const selectTurn = (turn) => {
				setSelTurn(turn);
				setDialogOpen(true);
				if (turnContent(turn) === void 0) fetchTurn(turn);
			};
			const [jumping, setJumping] = useState$1(false);
			const conversationOf = (target) => {
				try {
					return (ctx?.get?.("uiConversation"))?.binding?.(target);
				} catch {
					return;
				}
			};
			const sessionFaceOf = (target) => {
				try {
					return (ctx?.get?.("sessions"))?.binding?.(target);
				} catch {
					return;
				}
			};
			const locateSeqFor = (turn) => {
				const outlineSeq = isCurrentSession ? outline?.find((item) => item.turn === turn)?.seq : void 0;
				if (outlineSeq !== void 0) return outlineSeq;
				const turnSeq = turnContent(turn)?.seq;
				return typeof turnSeq === "number" && turnSeq >= 0 ? turnSeq : void 0;
			};
			const jumpToTurn = (turn) => {
				if (jumping) return;
				const target = sel.id;
				const seq = locateSeqFor(turn);
				if (seq === void 0) return;
				setJumping(true);
				try {
					openSession(target);
				} catch {}
				const scrollPoll = (left) => {
					const anchor = (conversationOf(target)?.target?.("chat")?.getSnapshot()?.navigation?.items?.() ?? []).find((item) => item.turn === turn)?.anchorKey;
					if (anchor !== void 0) {
						const row = findChatRow(target, anchor);
						if (row !== null) {
							scrollRowIntoView(row);
							setJumping(false);
							return;
						}
					}
					if (left <= 0) {
						setJumping(false);
						return;
					}
					requestAnimationFrame(() => scrollPoll(left - 1));
				};
				const facePoll = (left) => {
					const face = sessionFaceOf(target);
					if (face !== void 0) {
						try {
							conversationOf(target)?.activate?.("chat");
						} catch {}
						face.session.loadThrough(seq).then(() => scrollPoll(60)).catch(() => setJumping(false));
						return;
					}
					if (left <= 0) {
						setJumping(false);
						return;
					}
					requestAnimationFrame(() => facePoll(left - 1));
				};
				facePoll(40);
			};
			const bridge = useMemo$1(() => {
				const outEdges = group.edges.filter((e) => e.from === sel.id);
				const manualOut = group.manualLinks.filter((l) => l.from === sel.id);
				return buildTurnBridge(sel.handoffHits, turnsData?.turnSeqs ?? [], outEdges, manualOut, (id) => byId.get(id)?.forkMarkerSeq);
			}, [
				group.edges,
				group.manualLinks,
				sel.id,
				sel.handoffHits,
				turnsData?.turnSeqs,
				byId
			]);
			const activeTurn = hoveredTurn ?? selTurn;
			const exactTargets = useMemo$1(() => {
				const s = /* @__PURE__ */ new Set();
				for (const l of bridge.exactLinks) if (l.turn === activeTurn) s.add(l.targetId);
				return s;
			}, [bridge.exactLinks, activeTurn]);
			const isAmbiguousActive = bridge.ambiguousTurns.has(activeTurn);
			const bridgedTargets = useMemo$1(() => {
				const s = new Set(exactTargets);
				if (isAmbiguousActive) for (const id of bridge.ambiguousTargets) s.add(id);
				return s;
			}, [
				exactTargets,
				isAmbiguousActive,
				bridge.ambiguousTargets
			]);
			const exactBridgeForSel = bridge.exactLinks.filter((l) => l.turn === selTurn);
			const isAmbiguousSel = bridge.ambiguousTurns.has(selTurn);
			const selManualIn = group.manualLinks.filter((l) => l.to === sel.id);
			const selManualOut = group.manualLinks.filter((l) => l.from === sel.id);
			const selOut = [...group.edges.filter((e) => e.from === sel.id).map((e) => ({
				id: e.to,
				branch: displayKind(e, degree, forkChild) === "branch",
				manual: false,
				unlink: null
			})), ...selManualOut.map((l) => ({
				id: l.to,
				branch: (degree.get(sel.id)?.out ?? 0) >= 2,
				manual: true,
				unlink: l
			}))];
			const titleOf = (id) => byId.get(id)?.title ?? t("node.untitled");
			const focusEdgeTurn = (fromId, toId) => {
				if (fromId !== sel.id) return;
				const exact = bridge.exactLinks.find((l) => l.targetId === toId);
				if (exact !== void 0) {
					selectTurn(exact.turn);
					return;
				}
				if (bridge.ambiguousTargets.has(toId) && sel.handoffHits.length > 0) selectTurn(sel.handoffHits[0].turn);
			};
			return h("div", { style: {
				flex: "1 1 auto",
				minHeight: 0,
				display: "flex",
				flexDirection: "column",
				gap: 8
			} }, h("div", { style: {
				display: "flex",
				alignItems: "center",
				gap: 6,
				flexWrap: "wrap"
			} }, h(P.Button, {
				className: "st-hit-target",
				variant: "ghost",
				size: "sm",
				onClick: onBack
			}, "← " + t("micro.back")), h("span", { style: {
				fontSize: 12.5,
				fontWeight: 600,
				flex: 1,
				minWidth: 0,
				overflow: "hidden",
				textOverflow: "ellipsis",
				whiteSpace: "nowrap"
			} }, group.head.title ?? t("node.untitled")), h(P.Tag, { tone: "neutral" }, t("feed.chainCount", { count: group.nodes.length })), subLayout.windowed ? h("span", { style: {
				fontSize: 11,
				color: DIM
			} }, t("micro.windowed", { total: group.nodes.length })) : null), h("div", { style: {
				flex: "0 0 auto",
				maxHeight: 220,
				overflow: "auto",
				border: "1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.25))",
				borderRadius: 8,
				background: "var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,0.03))"
			} }, h("div", { style: {
				position: "relative",
				width: subLayout.innerW,
				height: subLayout.innerH
			} }, h("svg", {
				width: subLayout.innerW,
				height: subLayout.innerH,
				style: {
					position: "absolute",
					inset: 0
				}
			}, h("defs", null, h("marker", {
				id: "st-sub-handoff",
				markerWidth: 7,
				markerHeight: 7,
				refX: 6,
				refY: 3.5,
				orient: "auto"
			}, h("path", {
				d: "M0,0 L7,3.5 L0,7 z",
				fill: ACCENT
			})), h("marker", {
				id: "st-sub-branch",
				markerWidth: 7,
				markerHeight: 7,
				refX: 6,
				refY: 3.5,
				orient: "auto"
			}, h("path", {
				d: "M0,0 L7,3.5 L0,7 z",
				fill: BRANCH
			})), h("marker", {
				id: "st-sub-manual",
				markerWidth: 7,
				markerHeight: 7,
				refX: 6,
				refY: 3.5,
				orient: "auto"
			}, h("path", {
				d: "M0,0 L7,3.5 L0,7 z",
				fill: MANUAL
			}))), ...subLayout.edges.map((e, i) => {
				const fb = subLayout.boxById.get(e.from);
				const tb = subLayout.boxById.get(e.to);
				if (fb === void 0 || tb === void 0) return null;
				const kind = displayKind(e, degree, forkChild);
				const isHighlighted = e.from === sel.id && bridgedTargets.has(e.to);
				const d = subgraphEdgePath(fb, tb, i);
				return h("g", {
					key: "se-" + String(i),
					style: e.from === sel.id ? { cursor: "pointer" } : void 0,
					onClick: () => focusEdgeTurn(e.from, e.to)
				}, h("path", {
					d,
					fill: "none",
					stroke: kind === "branch" ? BRANCH : ACCENT,
					strokeWidth: isHighlighted ? 2.8 : 1.6,
					markerEnd: kind === "branch" ? "url(#st-sub-branch)" : "url(#st-sub-handoff)",
					opacity: isHighlighted ? 1 : .78
				}), h("path", {
					d,
					fill: "none",
					stroke: "transparent",
					strokeWidth: 10
				}));
			}), ...subLayout.manualLinks.map((l, i) => {
				const fb = subLayout.boxById.get(l.from);
				const tb = subLayout.boxById.get(l.to);
				if (fb === void 0 || tb === void 0) return null;
				const isHighlighted = l.from === sel.id && bridgedTargets.has(l.to);
				const d = subgraphEdgePath(fb, tb, i + 2);
				return h("path", {
					key: "sm-" + String(i),
					d,
					fill: "none",
					stroke: MANUAL,
					strokeWidth: isHighlighted ? 2.6 : 1.6,
					strokeDasharray: "6 4",
					markerEnd: "url(#st-sub-manual)",
					opacity: isHighlighted ? 1 : .88
				});
			})), ...subLayout.nodes.map((n) => {
				const box = subLayout.boxById.get(n.id);
				if (box === void 0) return null;
				const isSel = n.id === sel.id;
				const isCurrent = sessionId !== void 0 && n.id === sessionId;
				const isBridged = bridgedTargets.has(n.id);
				const isDropTarget = dragLink.hoverTargetId === n.id;
				const isDraggingSource = dragLink.draggingId === n.id;
				const deg = degree.get(n.id);
				const border = nodeBorderColor(n, isSel, isBridged, deg?.in ?? 0, deg?.out ?? 0);
				return h("div", {
					key: n.id,
					"data-drop-session-id": n.id,
					className: "st-dag-node" + (isDropTarget ? " st-drop-active" : ""),
					role: "button",
					tabIndex: 0,
					title: t("node.hint"),
					onPointerDown: (ev) => dragLink.startDrag(ev, n),
					onClick: () => {
						if (dragLink.consumeSuppressClick()) return;
						setSelectedId(n.id);
					},
					onDoubleClick: () => openSession(n.id),
					onKeyDown: (ev) => {
						if (ev.key === "Enter" || ev.key === " ") {
							ev.preventDefault();
							setSelectedId(n.id);
						}
					},
					style: {
						position: "absolute",
						left: box.x,
						top: box.y,
						width: 136,
						height: 54,
						boxSizing: "border-box",
						padding: "5px 8px",
						borderRadius: 7,
						cursor: "pointer",
						userSelect: "none",
						opacity: isDraggingSource ? .35 : n.archived === true ? .82 : 1,
						display: "flex",
						flexDirection: "column",
						justifyContent: "space-between",
						background: isSel ? "var(--dsw-alias-interactive-bg-hover, rgba(59,130,246,0.10))" : "var(--st-surface-elevated)",
						border: (isSel || isBridged ? "2px " : n.archived === true ? "1.5px " : "1px ") + (n.archived === true ? "dashed " : "solid ") + (n.archived === true && !isSel && !isBridged ? "var(--dsw-alias-border-l1, rgba(148,163,184,0.55))" : border)
					}
				}, h("div", { style: {
					display: "flex",
					alignItems: "center",
					gap: 4,
					minWidth: 0
				} }, n.scheduled === true ? ClockIcon({ title: t("node.scheduled") }) : null, h("span", { style: {
					fontSize: 11.5,
					fontWeight: isSel || isCurrent ? 600 : 500,
					overflow: "hidden",
					textOverflow: "ellipsis",
					whiteSpace: "nowrap"
				} }, (isCurrent ? "● " : "") + (n.title ?? t("node.untitled")))), h("div", { style: {
					display: "flex",
					alignItems: "center",
					justifyContent: "space-between",
					fontSize: 10.5,
					fontFamily: MONO,
					color: DIM
				} }, h("span", null, dayKeyOf(n.createdAt)), n.handoffUsed || n.seeded && n.forkMarkerSeq == null ? h("span", { style: { color: LAST_NUDGE } }, "handoff") : n.forkMarkerSeq != null ? h("span", { style: { color: BRANCH } }, "fork") : null));
			}))), h("div", { style: {
				flex: "1 1 auto",
				minHeight: 0,
				overflowY: "auto",
				display: "flex",
				flexDirection: "column",
				gap: 6,
				border: "1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.25))",
				borderRadius: 8,
				padding: "8px 10px"
			} }, h("div", { style: {
				display: "flex",
				alignItems: "center",
				gap: 6
			} }, sel.scheduled === true ? ClockIcon({ title: t("node.scheduled") }) : null, h("div", { style: {
				fontSize: 13,
				fontWeight: 600,
				flex: 1,
				minWidth: 0,
				overflow: "hidden",
				textOverflow: "ellipsis",
				whiteSpace: "nowrap"
			} }, sel.title ?? t("node.untitled")), h(P.Button, {
				className: "st-hit-target",
				variant: "ghost",
				size: "sm",
				onClick: () => openSession(sel.id)
			}, t("detail.open"))), h("div", {
				title: t("detail.rangeHint"),
				style: {
					color: DIM,
					fontSize: 11.5,
					fontFamily: MONO,
					fontVariantNumeric: "tabular-nums",
					display: "flex",
					alignItems: "baseline",
					gap: 5,
					flexWrap: "wrap"
				}
			}, h("span", null, fmt(sel.createdAt)), h("span", { style: { opacity: .55 } }, "→"), h("span", null, fmt(sel.lastAt))), (() => {
				const inItems = [];
				if (sel.parent !== null) inItems.push(byId.has(sel.parent) ? h("span", {
					key: "nat",
					style: {
						display: "inline-flex",
						alignItems: "center",
						gap: 4
					}
				}, h("span", { style: { color: DIM } }, "←"), h("span", {
					style: {
						cursor: "pointer",
						textDecoration: "underline"
					},
					onClick: () => setSelectedId(sel.parent)
				}, titleOf(sel.parent)), (degree.get(sel.parent)?.out ?? 0) >= 2 ? h("span", { style: { color: BRANCH } }, "⑂") : null) : h("span", {
					key: "natmiss",
					style: { color: DIM }
				}, "← " + t("lineage.fromMissing", { id: shortId(sel.parent) })));
				for (const l of selManualIn) inItems.push(h("span", {
					key: "mi-" + l.from + l.to,
					style: {
						display: "inline-flex",
						alignItems: "center",
						gap: 4
					}
				}, h("span", { style: { color: DIM } }, "←"), h("span", { style: { color: MANUAL } }, titleOf(l.from)), h(P.Button, {
					className: "st-hit-target",
					variant: "ghost",
					size: "sm",
					disabled: busy,
					title: t("link.disconnectTitle"),
					onClick: () => onUnlink(l.from, l.to)
				}, t("link.disconnect"))));
				const outItems = selOut.map((o, i) => h("span", {
					key: "out-" + String(i),
					style: {
						display: "inline-flex",
						alignItems: "center",
						gap: 4
					}
				}, h("span", { style: { color: DIM } }, "→"), h("span", {
					style: {
						cursor: "pointer",
						textDecoration: "underline",
						...o.manual ? { color: MANUAL } : {}
					},
					onClick: () => {
						if (byId.has(o.id)) setSelectedId(o.id);
					}
				}, titleOf(o.id)), o.branch ? h("span", { style: { color: BRANCH } }, "⑂") : null, o.unlink !== null ? h(P.Button, {
					className: "st-hit-target",
					variant: "ghost",
					size: "sm",
					disabled: busy,
					title: t("link.disconnectTitle"),
					onClick: () => onUnlink(o.unlink.from, o.unlink.to)
				}, t("link.disconnect")) : null));
				if (inItems.length === 0 && outItems.length === 0) return null;
				return h("div", { style: {
					display: "flex",
					flexDirection: "column",
					gap: 3,
					fontSize: 12
				} }, inItems.length > 0 ? h("div", { style: {
					display: "flex",
					flexWrap: "wrap",
					alignItems: "center",
					gap: "2px 10px"
				} }, inItems) : null, outItems.length > 0 ? h("div", { style: {
					display: "flex",
					flexWrap: "wrap",
					alignItems: "center",
					gap: "2px 10px"
				} }, outItems) : null);
			})(), turnsData !== null && turnsData.turns > 0 ? h("div", { style: {
				display: "flex",
				flexWrap: "wrap",
				alignItems: "center",
				gap: 4,
				padding: "2px 0"
			} }, ...Array.from({ length: turnsData.turns }, (_, i) => i + 1).map((tn) => {
				const isHandoff = (turnsData.handoffTurns ?? []).some((x) => x.turn === tn);
				const isExact = bridge.exactLinks.some((l) => l.turn === tn);
				const active = tn === selTurn;
				return h("button", {
					key: "tb-" + String(tn),
					type: "button",
					className: "st-hit-target",
					title: t("turns.barTitle", { turn: tn }) + (tn === 1 ? t("turns.suffixFirst") : "") + (tn === turnsData.turns ? t("turns.suffixLast") : "") + (isHandoff ? t("turns.suffixHandoff") : ""),
					onClick: () => selectTurn(tn),
					onMouseEnter: () => setHoveredTurn(tn),
					onMouseLeave: () => setHoveredTurn((cur) => cur === tn ? null : cur),
					style: {
						flex: "0 0 auto",
						minWidth: 26,
						height: 24,
						padding: "0 6px",
						borderRadius: 5,
						fontSize: 11,
						fontFamily: MONO,
						cursor: "pointer",
						boxSizing: "border-box",
						color: active ? "#ffffff" : "inherit",
						background: active ? ACCENT : isHandoff ? "rgba(180,83,9,0.18)" : "var(--dsw-alias-state-idle-primary, rgba(128,128,128,0.16))",
						border: isExact ? "1.5px solid " + BRANCH : isHandoff ? "1px solid " + LAST_NUDGE : "1px solid transparent"
					}
				}, String(tn));
			})) : turnsData !== null ? h("div", { style: {
				color: DIM,
				fontSize: 11.5
			} }, t("turns.none")) : null, exactBridgeForSel.length > 0 ? h("div", { style: {
				display: "flex",
				flexWrap: "wrap",
				gap: 6,
				fontSize: 11.5,
				color: BRANCH
			} }, ...exactBridgeForSel.map((l) => h("span", {
				key: "br-" + l.targetId,
				style: {
					cursor: "pointer",
					textDecoration: "underline"
				},
				onClick: () => {
					if (byId.has(l.targetId)) setSelectedId(l.targetId);
				}
			}, t("micro.exactBridge", {
				turn: l.turn,
				target: titleOf(l.targetId)
			})))) : isAmbiguousSel ? h("div", { style: {
				fontSize: 11.5,
				color: LAST_NUDGE
			} }, t("micro.ambiguousBridge", { turn: selTurn })) : null, turnsData !== null && turnsData.turns > 0 ? h("div", { style: {
				display: "flex",
				alignItems: "center",
				gap: 6
			} }, h("span", { style: {
				color: DIM,
				fontSize: 11.5,
				fontVariantNumeric: "tabular-nums"
			} }, t("turns.position", {
				turn: selTurn,
				total: turnsData.turns
			})), h(P.Button, {
				className: "st-hit-target",
				variant: "ghost",
				size: "sm",
				disabled: jumping || locateSeqFor(selTurn) === void 0,
				title: t("turns.jumpTitle"),
				onClick: () => jumpToTurn(selTurn)
			}, t("turns.jump")), h(P.Button, {
				className: "st-hit-target",
				variant: "ghost",
				size: "sm",
				style: { marginLeft: "auto" },
				onClick: () => setDialogOpen((o) => !o)
			}, dialogOpen ? t("micro.collapseTurn") : t("micro.expandTurn"))) : null, dialogOpen && (turnsData === null || turnsData.turns > 0) ? h("div", {
				title: t("turns.contentHint"),
				style: {
					flex: "1 1 auto",
					minHeight: 120,
					overflowY: "auto",
					fontSize: 12,
					lineHeight: 1.45,
					whiteSpace: "pre-wrap",
					wordBreak: "break-word",
					padding: "6px 8px",
					borderRadius: 6,
					background: "var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,0.06))"
				}
			}, turnsData === null ? h("span", { style: { color: DIM } }, t("state.loading")) : (() => {
				const tv = turnContent(selTurn);
				if (tv === void 0) return h("span", { style: { color: DIM } }, t("state.loading"));
				const userText = tv.user === "" ? h("span", { style: { color: DIM } }, t("turns.noUserText")) : tv.user + (tv.userClipped === true ? t("turns.truncated") : "");
				return [h("div", {
					key: "u",
					title: t("turns.roleUser"),
					style: {
						marginBottom: 6,
						borderLeft: "2px solid rgba(128,128,128,0.55)",
						paddingLeft: 8
					}
				}, userText), h("div", {
					key: "a",
					title: t("turns.roleAssistant"),
					style: {
						borderLeft: "2px solid var(--dsw-alias-label-caption, rgba(200,200,200,0.9))",
						paddingLeft: 8
					}
				}, tv.assistantReasoning === true ? h("div", { style: {
					color: DIM,
					fontSize: 11,
					marginBottom: 2
				} }, t("turns.reasoningPrefix")) : null, tv.assistant === "" ? h("span", { style: { color: DIM } }, t("turns.noAssistantReply")) : h(P.MarkdownText, {
					text: tv.assistant,
					streaming: false,
					labels: mdLabels
				}), tv.assistantClipped === true ? h("span", { style: { color: DIM } }, t("turns.truncated")) : null)];
			})()) : null), h(DragOverlay, {
				drag: dragLink.activeDrag,
				snapBack: dragLink.snapBack,
				nodesById: byId,
				t
			}));
		}
		//#endregion
		//#region src/client/styles.ts
		/**
		* Scoped stylesheet injector for the session-timeline panel ([data-st-root]).
		*
		* Provides CSS rules that inline styles cannot express:
		* - :focus-visible keyboard focus rings (Apple HIG desktop focus discipline)
		* - prefers-reduced-motion / prefers-reduced-transparency overrides
		* - light/dark semantic color variables backed by tokens.ts
		* - minimum 24x24 interactive hit targets
		*/
		const STYLE_ATTR = "data-st-timeline-style";
		const PANEL_CSS = `
[data-st-root] {
  --st-branch: ${LIGHT_PALETTE.branch};
  --st-manual: ${LIGHT_PALETTE.manual};
  --st-await-parent: ${LIGHT_PALETTE.awaitParent};
  --st-await-child: ${LIGHT_PALETTE.awaitChild};
  --st-surface-elevated: var(--dsw-alias-bg-layer-3, #ffffff);
  --st-focus-ring: var(--dsw-alias-state-business-primary, #2563eb);
}

@media (prefers-color-scheme: dark) {
  [data-st-root] {
    --st-branch: ${DARK_PALETTE.branch};
    --st-manual: ${DARK_PALETTE.manual};
    --st-await-parent: ${DARK_PALETTE.awaitParent};
    --st-await-child: ${DARK_PALETTE.awaitChild};
    --st-surface-elevated: var(--dsw-alias-bg-layer-3, ${DARK_PALETTE.surface});
  }
}

:is([data-theme="dark"], .dark, .theme-dark) [data-st-root] {
  --st-branch: ${DARK_PALETTE.branch};
  --st-manual: ${DARK_PALETTE.manual};
  --st-await-parent: ${DARK_PALETTE.awaitParent};
  --st-await-child: ${DARK_PALETTE.awaitChild};
  --st-surface-elevated: var(--dsw-alias-bg-layer-3, ${DARK_PALETTE.surface});
}

[data-st-root] :is(button, a, select, input, [tabindex], [role="button"]):focus-visible {
  outline: 2px solid var(--st-focus-ring);
  outline-offset: 2px;
}

[data-st-root] .st-hit-target {
  min-width: 24px;
  min-height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

[data-st-root] .st-feed-item {
  transition: background-color 120ms ease, border-color 120ms ease;
}

[data-st-root] .st-feed-item:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.08));
}

[data-st-root] .st-dag-node {
  transition: border-color 120ms ease, box-shadow 120ms ease;
}

[data-st-root] .st-dag-node:hover {
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.14);
}

[data-st-root] .st-drop-active {
  border-color: var(--st-manual) !important;
  box-shadow: 0 0 0 2px rgba(245, 158, 11, 0.28);
}

.st-drag-ghost-snap {
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease;
}

@keyframes st-rainbow-shift {
  0% { background-position: 0% 50%; }
  50% { background-position: 100% 50%; }
  100% { background-position: 0% 50%; }
}

[data-st-root] .st-rainbow-btn {
  position: relative;
  border: 1.5px solid transparent;
  border-radius: 999px;
  padding: 2px 11px;
  height: 24px;
  font-size: 11.5px;
  font-weight: 500;
  letter-spacing: -0.01em;
  color: var(--dsw-alias-label-primary, #f5f5f7);
  cursor: pointer;
  background:
    linear-gradient(var(--st-surface-elevated), var(--st-surface-elevated)) padding-box,
    linear-gradient(125deg, #0a84ff, #5e5ce6, #bf5af2, #ff375f, #ff9f0a, #40c8e0, #0a84ff) border-box;
  background-size: 100% 100%, 260% 260%;
  animation: st-rainbow-shift 5.5s ease infinite;
  box-shadow:
    0 1px 4px rgba(0, 0, 0, 0.24),
    0 0 12px rgba(191, 90, 242, 0.22),
    inset 0 0.5px 0 rgba(255, 255, 255, 0.28);
  backdrop-filter: blur(12px) saturate(160%);
  -webkit-backdrop-filter: blur(12px) saturate(160%);
  transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease;
}

[data-st-root] .st-rainbow-btn:hover {
  transform: translateY(-0.5px) scale(1.02);
  box-shadow:
    0 2px 10px rgba(0, 0, 0, 0.28),
    0 0 18px rgba(191, 90, 242, 0.38),
    inset 0 0.5px 0 rgba(255, 255, 255, 0.42);
}

[data-st-root] .st-rainbow-btn[data-active="true"] {
  color: #ffffff;
  background:
    linear-gradient(125deg, rgba(10, 132, 255, 0.82), rgba(191, 90, 242, 0.82), rgba(255, 55, 95, 0.82), rgba(255, 159, 10, 0.82)) padding-box,
    linear-gradient(125deg, rgba(255, 255, 255, 0.7), rgba(255, 255, 255, 0.25)) border-box;
  background-size: 240% 240%, 100% 100%;
  box-shadow:
    0 2px 14px rgba(191, 90, 242, 0.45),
    inset 0 1px 0 rgba(255, 255, 255, 0.45);
}

@media (prefers-reduced-motion: reduce) {
  [data-st-root],
  [data-st-root] * {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}

@media (prefers-reduced-transparency: reduce) {
  [data-st-root] .st-elevated-surface {
    backdrop-filter: none !important;
    background: var(--st-surface-elevated) !important;
  }
}
`.trim();
		let activeMounts = 0;
		/** Mount scoped panel styles into document.head; returns a disposer for ctx.effect. */
		function installPanelStyles() {
			if (typeof document === "undefined" || document.head === null) return () => {};
			activeMounts += 1;
			let el = document.head.querySelector("style[data-st-timeline-style]");
			if (el === null) {
				el = document.createElement("style");
				el.setAttribute(STYLE_ATTR, "1");
				el.textContent = PANEL_CSS;
				document.head.appendChild(el);
			}
			let disposed = false;
			return () => {
				if (disposed) return;
				disposed = true;
				activeMounts = Math.max(0, activeMounts - 1);
				if (activeMounts === 0) {
					const current = document.head.querySelector("style[data-st-timeline-style]");
					if (current !== null) current.remove();
				}
			};
		}
		//#endregion
		//#region src/client/index.ts
		/**
		* @columforge/session-timeline — client: right sidebar tab (session timeline).
		*
		* Hybrid two-mode architecture (Option C):
		* 1. Macro Mixed Timeline Feed: connected-component lineage chain cards + compact
		*    standalone session rows in a single variable-height virtualized scroll list.
		* 2. Micro Local Subgraph View (./micro-view): compact layered DAG (<=220px),
		*    breadcrumb return, honest Turn-to-Successor bidirectional bridge, live
		*    turnOutline subscription, and MarkdownText turn dialog with [Locate].
		*
		* All visible copy routes through the Client locale service (8 languages).
		* Scoped CSS ([data-st-root]) provides :focus-visible rings, >=24x24 hit targets,
		* and prefers-reduced-motion / prefers-reduced-transparency compliance.
		*
		* ⚠️ client must export const inject; slots.register requires a name field.
		*/
		const { useCallback, useEffect, useMemo, useRef, useState } = React;
		const POLL_MS = 8e3;
		const BUILD_POLL_MS = 1e3;
		const TAB_ID = "@columforge/session-timeline";
		const TAB_KIND = "session-timeline";
		const CHAIN_ROW_H = 86;
		const SINGLE_ROW_H = 44;
		const ARCHIVED_BORDER = "var(--dsw-alias-border-l1, rgba(148, 163, 184, 0.55))";
		const BALL_PALETTE = [
			"#0a84ff",
			"#5e5ce6",
			"#bf5af2",
			"#ff375f",
			"#ff9f0a",
			"#30d158",
			"#40c8e0",
			"#66d4cf",
			"#ff6961",
			"#ffd60a",
			"#64d2ff",
			"#ac8e68"
		];
		function interpolate(template, params) {
			if (params === void 0) return template;
			return template.replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match);
		}
		let T = (key, params) => interpolate(zh[key] ?? key, params);
		function notifyAll(listeners) {
			for (const listener of [...listeners]) listener();
		}
		function subscribeTo(listeners, listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		}
		const viewBucket = {
			value: null,
			listeners: /* @__PURE__ */ new Set()
		};
		function setViewBucket(value) {
			if (viewBucket.value === value) return;
			viewBucket.value = value;
			notifyAll(viewBucket.listeners);
		}
		function subscribeViewBucket(listener) {
			return subscribeTo(viewBucket.listeners, listener);
		}
		const archiveView = {
			value: "all",
			listeners: /* @__PURE__ */ new Set()
		};
		function setArchiveView(value) {
			if (archiveView.value === value) return;
			archiveView.value = value;
			notifyAll(archiveView.listeners);
		}
		function subscribeArchiveView(listener) {
			return subscribeTo(archiveView.listeners, listener);
		}
		const laneView = {
			value: {
				collapsed: /* @__PURE__ */ new Set(),
				hidden: /* @__PURE__ */ new Set()
			},
			listeners: /* @__PURE__ */ new Set()
		};
		function subscribeLaneView(listener) {
			return subscribeTo(laneView.listeners, listener);
		}
		function toggleLaneHidden(laneId) {
			const next = new Set(laneView.value.hidden);
			if (next.has(laneId)) next.delete(laneId);
			else next.add(laneId);
			laneView.value = {
				...laneView.value,
				hidden: next
			};
			notifyAll(laneView.listeners);
		}
		function setLanesHidden(ids) {
			laneView.value = {
				...laneView.value,
				hidden: ids
			};
			notifyAll(laneView.listeners);
		}
		/** Shared /list snapshot store: eliminates duplicate polling in TabTitle when PanelBody is active. */
		const snapshotCache = /* @__PURE__ */ new Map();
		const snapshotListeners = /* @__PURE__ */ new Set();
		function setSharedSnapshot(key, snap) {
			snapshotCache.set(key, snap);
			notifyAll(snapshotListeners);
		}
		function getSharedSnapshot(key) {
			return snapshotCache.get(key);
		}
		function subscribeSnapshot(listener) {
			return subscribeTo(snapshotListeners, listener);
		}
		function listUrl(workspace, sessionId) {
			const q = new URLSearchParams();
			if (workspace !== void 0) q.set("workspace", workspace);
			else if (sessionId !== void 0) q.set("session", sessionId);
			const s = q.toString();
			return "/session-timeline/api/list" + (s === "" ? "" : "?" + s);
		}
		function fetchWorkspaces() {
			const ctrl = new AbortController();
			const tid = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
			return fetch("/session-timeline/api/workspaces", { signal: ctrl.signal }).then((r) => r.json()).then((d) => d?.ok === true ? d.workspaces ?? [] : null).catch(() => null).finally(() => clearTimeout(tid));
		}
		function useSnapshot(t, workspace, sessionId) {
			const [snap, setSnap] = useState(void 0);
			const timer = useRef(null);
			const pollRef = useRef(() => {});
			useEffect(() => {
				let alive = true;
				const request = async () => {
					if (workspace === void 0 && sessionId === void 0) return {
						ok: false,
						code: "noSession"
					};
					const ctrl = new AbortController();
					const tid = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
					try {
						return await (await fetch(listUrl(workspace, sessionId), { signal: ctrl.signal })).json();
					} catch {
						return null;
					} finally {
						clearTimeout(tid);
					}
				};
				const poll = async () => {
					const data = await request();
					if (!alive) return;
					if (data !== null) {
						setSnap(data);
						setSharedSnapshot(listUrl(workspace, sessionId), data);
					}
					if (document.hidden) return;
					if (timer.current !== null) clearTimeout(timer.current);
					const delay = data?.partial === true ? BUILD_POLL_MS : POLL_MS;
					timer.current = setTimeout(() => {
						timer.current = null;
						poll();
					}, delay);
				};
				pollRef.current = () => {
					poll();
				};
				const onVis = () => {
					if (!document.hidden) poll();
				};
				document.addEventListener("visibilitychange", onVis);
				poll();
				return () => {
					alive = false;
					if (timer.current !== null) clearTimeout(timer.current);
					document.removeEventListener("visibilitychange", onVis);
				};
			}, [
				t,
				workspace,
				sessionId
			]);
			return [snap, () => pollRef.current()];
		}
		var PanelBoundary = class extends React.Component {
			constructor(props) {
				super(props);
				this.state = { error: null };
			}
			static getDerivedStateFromError(error) {
				return { error };
			}
			render() {
				if (this.state.error !== null) return h("div", { style: {
					color: "var(--dsw-alias-state-error-primary)",
					fontSize: 12.5,
					padding: 12
				} }, T("state.renderFailed", { message: String(this.state.error.message ?? this.state.error) }));
				return this.props.children;
			}
		};
		/** Compact inline SVG preview mirroring the real layered DAG topology & edge kinds (up to 8 nodes). */
		function miniChainSvg(group) {
			const mini = computeSubgraphLayout(group.nodes, group.edges, group.manualLinks, group.head.id, 8);
			const degree = lineageDegrees(group.edges, group.manualLinks);
			const byId = new Map(group.nodes.map((n) => [n.id, n]));
			const forkChild = (id) => byId.get(id)?.forkMarkerSeq != null;
			const colCounts = /* @__PURE__ */ new Map();
			let maxLayer = 0;
			for (const box of mini.boxById.values()) {
				if (box.layer > maxLayer) maxLayer = box.layer;
				colCounts.set(box.layer, (colCounts.get(box.layer) ?? 0) + 1);
			}
			const H = 24;
			const PAD_X = 7;
			const STEP_X = 20;
			const posOf = /* @__PURE__ */ new Map();
			for (const box of mini.boxById.values()) {
				const count = colCounts.get(box.layer) ?? 1;
				const y = count <= 1 ? H / 2 : 5 + box.row / (count - 1) * (H - 10);
				posOf.set(box.id, {
					x: PAD_X + box.layer * STEP_X,
					y
				});
			}
			const curve = (a, b) => {
				const mx = (a.x + b.x) / 2;
				return `M ${a.x} ${a.y} C ${mx} ${a.y}, ${mx} ${b.y}, ${b.x} ${b.y}`;
			};
			const w = Math.max(44, PAD_X * 2 + maxLayer * STEP_X + (mini.windowed ? 12 : 0));
			return h("svg", {
				width: w,
				height: H,
				style: {
					flex: "0 0 auto",
					display: "block"
				}
			}, ...mini.edges.map((e, i) => {
				const a = posOf.get(e.from);
				const b = posOf.get(e.to);
				if (a === void 0 || b === void 0) return null;
				const color = displayKind(e, degree, forkChild) === "branch" ? BRANCH : ACCENT;
				return h("path", {
					key: "me-" + String(i),
					d: curve(a, b),
					fill: "none",
					stroke: color,
					strokeWidth: 1.5,
					opacity: .85
				});
			}), ...mini.manualLinks.map((l, i) => {
				const a = posOf.get(l.from);
				const b = posOf.get(l.to);
				if (a === void 0 || b === void 0) return null;
				return h("path", {
					key: "mm-" + String(i),
					d: curve(a, b),
					fill: "none",
					stroke: MANUAL,
					strokeWidth: 1.5,
					strokeDasharray: "3 2",
					opacity: .9
				});
			}), ...mini.nodes.map((n) => {
				const p = posOf.get(n.id);
				if (p === void 0) return null;
				return h("circle", {
					key: n.id,
					cx: p.x,
					cy: p.y,
					r: 3,
					fill: n.handoffUsed || n.seeded ? LAST_NUDGE : ACCENT
				});
			}), mini.windowed ? h("text", {
				x: w - 10,
				y: 15,
				fontSize: 10,
				fill: DIM,
				fontFamily: MONO
			}, "…") : null);
		}
		function PanelBody(props) {
			const { sessionId, openSession, ctx } = props;
			const t = props.t ?? T;
			const [workspaces, setWorkspaces] = useState(null);
			const [workspace, setWorkspace] = useState(void 0);
			const [snap, refresh] = useSnapshot(t, workspace, sessionId);
			const [msg, setMsg] = useState(null);
			const [busy, setBusy] = useState(false);
			const [activeChainId, setActiveChainId] = useState(null);
			const [activeFocusId, setActiveFocusId] = useState(void 0);
			const rootRef = useRef(null);
			const feedViewportRef = useRef(null);
			const savedScrollTopRef = useRef(0);
			const lastFeedIdRef = useRef(null);
			const pendingRestoreRef = useRef(false);
			const [scrollTop, setScrollTop] = useState(0);
			const scrollRafRef = useRef(null);
			const lastScrollTopRef = useRef(0);
			const [viewportH, setViewportH] = useState(420);
			const [hoverDay, setHoverDay] = useState(null);
			const [poolState, setPoolState] = useState(null);
			useEffect(() => {
				fetchWorkspaces().then((ws) => {
					if (ws !== null) setWorkspaces(ws);
				});
			}, []);
			useEffect(() => {
				setViewBucket(workspace ?? null);
				return () => setViewBucket(null);
			}, [workspace]);
			const sessionBucketRef = useRef(void 0);
			useEffect(() => {
				if (workspace === void 0 && snap?.bucket !== void 0) sessionBucketRef.current = snap.bucket;
			}, [workspace, snap]);
			const [archiveMode, setArchiveModeState] = useState(archiveView.value);
			const setArchiveMode = (mode) => {
				setArchiveModeState(mode);
				setArchiveView(mode);
			};
			const [laneV, setLaneVState] = useState(laneView.value);
			useEffect(() => subscribeLaneView(() => setLaneVState(laneView.value)), []);
			const [pickerOpen, setPickerOpen] = useState(false);
			const [sortBy, setSortBy] = useState("lastAt");
			const [newestFirst, setNewestFirst] = useState(true);
			const isGlobal = workspace === GLOBAL_WORKSPACE;
			const edges = snap?.edges ?? [];
			const manualLinks = snap?.manualLinks ?? [];
			const visibleNodes = useMemo(() => {
				return (snap?.sessions ?? []).filter((n) => !(archiveMode === "hide" && n.archived === true) && !(isGlobal && laneV.hidden.has(n.bucket)));
			}, [
				snap,
				archiveMode,
				isGlobal,
				laneV
			]);
			const bucketColorMap = useMemo(() => {
				return buildBucketColorMap([...(workspaces ?? []).map((w) => w.bucket), ...(snap?.sessions ?? []).map((n) => n.bucket)]);
			}, [workspaces, snap?.sessions]);
			const colorOfBucket = useCallback((bucket) => bucketColorMap.get(bucket) ?? bucketAccent(bucket), [bucketColorMap]);
			useEffect(() => {
				setPoolState(null);
			}, [workspace, activeChainId]);
			const feed = useMemo(() => buildChainFeed(visibleNodes, edges, manualLinks, sortBy, newestFirst), [
				visibleNodes,
				edges,
				manualLinks,
				sortBy,
				newestFirst
			]);
			const heights = useMemo(() => feed.items.map((g) => g.isChain ? CHAIN_ROW_H : SINGLE_ROW_H), [feed.items]);
			const overscanPx = Math.max(960, Math.round(viewportH * 1.4));
			const slice = useMemo(() => computeVirtualSlice(heights, scrollTop, viewportH, overscanPx), [
				heights,
				scrollTop,
				viewportH,
				overscanPx
			]);
			const miniSvgCache = useMemo(() => /* @__PURE__ */ new Map(), [feed]);
			const getMiniSvg = useCallback((group) => {
				let svg = miniSvgCache.get(group.id);
				if (svg === void 0) {
					svg = miniChainSvg(group);
					miniSvgCache.set(group.id, svg);
				}
				return svg;
			}, [miniSvgCache]);
			const onFeedScroll = useCallback((ev) => {
				lastScrollTopRef.current = ev.currentTarget.scrollTop;
				if (scrollRafRef.current !== null) return;
				scrollRafRef.current = requestAnimationFrame(() => {
					scrollRafRef.current = null;
					setScrollTop((prev) => Math.abs(prev - lastScrollTopRef.current) >= 32 || lastScrollTopRef.current === 0 ? lastScrollTopRef.current : prev);
				});
			}, []);
			useEffect(() => () => {
				if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
			}, []);
			useEffect(() => {
				const el = feedViewportRef.current;
				if (el === null || activeChainId !== null) return;
				setViewportH(el.clientHeight || 420);
				if (typeof ResizeObserver === "undefined") return;
				const ro = new ResizeObserver(() => setViewportH(el.clientHeight || 420));
				ro.observe(el);
				return () => ro.disconnect();
			}, [activeChainId, snap?.ok]);
			useEffect(() => {
				if (activeChainId !== null || !pendingRestoreRef.current) return;
				pendingRestoreRef.current = false;
				const targetScroll = savedScrollTopRef.current;
				const targetId = lastFeedIdRef.current;
				requestAnimationFrame(() => {
					if (feedViewportRef.current !== null) feedViewportRef.current.scrollTop = targetScroll;
					if (targetId !== null && rootRef.current !== null) Array.from(rootRef.current.querySelectorAll("[data-feed-id]")).find((el) => el.dataset.feedId === targetId)?.focus({ preventScroll: true });
				});
			}, [activeChainId]);
			const enterMicro = useCallback((group) => {
				savedScrollTopRef.current = feedViewportRef.current?.scrollTop ?? 0;
				lastFeedIdRef.current = group.id;
				setActiveFocusId(sessionId !== void 0 && group.nodes.some((n) => n.id === sessionId) ? sessionId : group.tail.id);
				setActiveChainId(group.id);
			}, [sessionId]);
			const returnToMacro = useCallback(() => {
				pendingRestoreRef.current = true;
				setActiveChainId(null);
			}, []);
			const scrollToDay = useCallback((dateKey) => {
				const idx = feed.items.findIndex((g) => g.nodes.some((n) => dayKeyOf(sortBy === "createdAt" ? n.createdAt : n.lastAt) === dateKey));
				if (idx < 0 || feedViewportRef.current === null) return;
				const y = offsetOfIndex(heights, idx);
				feedViewportRef.current.scrollTop = y;
				setScrollTop(y);
			}, [
				feed.items,
				heights,
				sortBy
			]);
			const nodesById = useMemo(() => new Map(visibleNodes.map((n) => [n.id, n])), [visibleNodes]);
			const act = useCallback(async (action, from, to) => {
				setBusy(true);
				setMsg(null);
				const payload = {
					from,
					to
				};
				if (workspace !== void 0) payload.workspace = workspace;
				else if (sessionId !== void 0) payload.session = sessionId;
				const r = await postLinkAction(action, payload);
				setBusy(false);
				if (r === null) {
					setMsg(t("error.requestFailed"));
					return;
				}
				if (r.ok !== true) {
					setMsg(errorText(t, r));
					return;
				}
				setMsg(action === "link" ? r.duplicate === true ? t("msg.linkDuplicate") : t("msg.linked") : t("msg.unlinked"));
				refresh();
			}, [
				workspace,
				sessionId,
				t,
				refresh
			]);
			const dragLink = useDragLink({
				disabled: busy || poolState !== null,
				onLink: (from, to) => {
					act("link", from, to);
				}
			});
			const toggleGravityPool = useCallback(() => {
				if (poolState !== null) {
					if (!poolState.rewinding) setPoolState({
						...poolState,
						rewinding: true
					});
					return;
				}
				const vp = feedViewportRef.current;
				if (vp === null) return;
				const vpRect = vp.getBoundingClientRect();
				if (vpRect.width < 20 || vpRect.height < 20) return;
				const domRects = /* @__PURE__ */ new Map();
				for (const el of Array.from(vp.querySelectorAll("[data-feed-id]"))) {
					const fid = el.dataset.feedId;
					if (fid === void 0) continue;
					const r = el.getBoundingClientRect();
					if (r.bottom < vpRect.top || r.top > vpRect.bottom) continue;
					domRects.set(fid, {
						x: r.left - vpRect.left,
						y: r.top - vpRect.top,
						w: r.width,
						h: r.height
					});
				}
				const originItems = [];
				for (let gi = 0; gi < feed.items.length; gi += 1) {
					const group = feed.items[gi];
					const rect = domRects.get(group.id);
					const onScreen = rect !== void 0;
					const offscreenDir = onScreen ? "none" : offsetOfIndex(heights, gi) < vp.scrollTop ? "above" : "below";
					const x = rect?.x ?? 0;
					const y = rect?.y ?? 0;
					const w = rect?.w ?? Math.max(120, vpRect.width - 16);
					const hVal = rect?.h ?? (group.isChain ? 78 : 38);
					if (group.isChain) {
						const baseIdx = originItems.length;
						group.nodes.forEach((node, idx) => {
							originItems.push({
								id: node.id,
								chainId: group.id,
								memberIndex: idx,
								memberTotal: group.nodes.length,
								title: node.title ?? t("node.untitled"),
								color: isGlobal ? colorOfBucket(node.bucket) : BALL_PALETTE[(baseIdx + idx) % BALL_PALETTE.length],
								archived: node.archived === true,
								onScreen,
								offscreenDir,
								x,
								y,
								w,
								h: hVal
							});
						});
					} else {
						const n = group.head;
						originItems.push({
							id: n.id,
							chainId: null,
							memberIndex: 0,
							memberTotal: 1,
							title: n.title ?? t("node.untitled"),
							color: isGlobal ? colorOfBucket(n.bucket) : BALL_PALETTE[originItems.length % BALL_PALETTE.length],
							archived: n.archived === true,
							onScreen,
							offscreenDir,
							x,
							y,
							w,
							h: hVal
						});
					}
				}
				if (originItems.length === 0) return;
				setPoolState({
					items: originItems,
					width: vpRect.width,
					height: vpRect.height,
					rewinding: false
				});
			}, [
				poolState,
				feed.items,
				heights,
				isGlobal,
				colorOfBucket,
				t
			]);
			const onPanelKeyDown = (ev) => {
				const target = ev.target;
				if (target !== null) {
					const tag = target.tagName;
					if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || target.isContentEditable) return;
				}
				if (activeChainId !== null) {
					if (ev.key === "Escape") {
						ev.preventDefault();
						returnToMacro();
					}
					return;
				}
				if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp" && ev.key !== "Enter") return;
				const items = Array.from(feedViewportRef.current?.querySelectorAll("[data-feed-id]") ?? []);
				if (items.length === 0) return;
				const activeEl = document.activeElement;
				const curIdx = activeEl !== null ? items.indexOf(activeEl) : -1;
				if (ev.key === "Enter" && curIdx >= 0) {
					const fid = items[curIdx].dataset.feedId;
					const g = fid !== void 0 ? feed.chainById.get(fid) : void 0;
					if (g !== void 0) {
						ev.preventDefault();
						enterMicro(g);
					}
					return;
				}
				ev.preventDefault();
				items[ev.key === "ArrowDown" ? Math.min(items.length - 1, curIdx + 1) : Math.max(0, curIdx <= 0 ? 0 : curIdx - 1)]?.focus();
			};
			const wsLabel = (w) => bucketTail(w.bucket, workspaces) + t("fmt.count", { count: w.sessions });
			const activeGroup = activeChainId !== null ? feed.chainById.get(activeChainId) : void 0;
			if (snap === void 0) return h("div", {
				"data-st-root": "",
				style: {
					color: DIM,
					fontSize: 12.5,
					padding: 12
				}
			}, t("state.loading"));
			if (snap.ok !== true) return h("div", {
				"data-st-root": "",
				style: {
					color: DIM,
					fontSize: 12.5,
					padding: 12
				}
			}, errorText(t, snap));
			return h("div", {
				ref: rootRef,
				"data-st-root": "",
				onKeyDown: onPanelKeyDown,
				style: {
					height: "100%",
					overflow: "hidden",
					boxSizing: "border-box",
					padding: "8px 12px 12px",
					display: "flex",
					flexDirection: "column",
					gap: 8
				}
			}, h("div", { style: {
				display: "flex",
				alignItems: "center",
				gap: 6,
				fontSize: 12,
				color: DIM,
				flexWrap: "wrap"
			} }, h("select", {
				value: workspace ?? "",
				title: t("header.workspaceTitle"),
				style: {
					fontSize: 12,
					maxWidth: 150,
					padding: "2px 4px",
					borderRadius: 6,
					border: "1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.35))",
					background: "var(--dsw-alias-bg-layer-2, transparent)",
					color: "inherit"
				},
				onChange: (ev) => {
					setActiveChainId(null);
					setWorkspace(ev.target.value === "" ? void 0 : ev.target.value);
				}
			}, h("option", { value: "" }, sessionBucketRef.current !== void 0 ? bucketTail(sessionBucketRef.current, workspaces) : t("header.workspaceCurrent")), h("option", { value: GLOBAL_WORKSPACE }, t("header.workspaceAll")), ...(workspaces ?? []).filter((w) => w.bucket !== sessionBucketRef.current && w.bucket !== "__global__").map((w) => h("option", {
				key: w.bucket,
				value: w.bucket,
				title: w.cwd ?? w.bucket
			}, wsLabel(w)))), h("select", {
				value: newestFirst ? "newOld" : "oldNew",
				title: t("header.orderTitle"),
				style: {
					fontSize: 12,
					padding: "2px 4px",
					borderRadius: 6,
					border: "1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.35))",
					background: "var(--dsw-alias-bg-layer-2, transparent)",
					color: "inherit"
				},
				onChange: (ev) => {
					setNewestFirst(ev.target.value === "newOld");
				}
			}, h("option", { value: "oldNew" }, t("header.orderOldNew")), h("option", { value: "newOld" }, t("header.orderNewOld"))), h("select", {
				value: sortBy,
				title: t("header.sortTitle"),
				style: {
					fontSize: 12,
					padding: "2px 4px",
					borderRadius: 6,
					border: "1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.35))",
					background: "var(--dsw-alias-bg-layer-2, transparent)",
					color: "inherit"
				},
				onChange: (ev) => {
					setSortBy(ev.target.value === "lastAt" ? "lastAt" : "createdAt");
				}
			}, h("option", { value: "createdAt" }, t("header.sortCreated")), h("option", { value: "lastAt" }, t("header.sortLast"))), h("select", {
				value: archiveMode,
				title: t("header.archiveTitle"),
				style: {
					fontSize: 12,
					padding: "2px 4px",
					borderRadius: 6,
					border: "1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.35))",
					background: "var(--dsw-alias-bg-layer-2, transparent)",
					color: "inherit"
				},
				onChange: (ev) => {
					setArchiveMode(ev.target.value === "hide" ? "hide" : "all");
				}
			}, h("option", { value: "all" }, t("header.archiveShowAll")), h("option", { value: "hide" }, t("header.archiveHide"))), isGlobal ? h("span", { style: { position: "relative" } }, h(P.Button, {
				className: "st-hit-target",
				variant: "ghost",
				size: "sm",
				onClick: () => setPickerOpen((o) => !o)
			}, t("header.laneFilter") + (laneV.hidden.size > 0 ? " " + String(Math.max(0, (workspaces?.length ?? 0) - laneV.hidden.size)) + "/" + String(workspaces?.length ?? 0) : "")), pickerOpen ? h("div", {
				className: "st-elevated-surface",
				style: {
					position: "absolute",
					top: "100%",
					right: 0,
					zIndex: 80,
					minWidth: 230,
					maxHeight: 280,
					overflowY: "auto",
					background: "var(--st-surface-elevated)",
					border: "1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.35))",
					borderRadius: 8,
					padding: "6px 8px",
					boxShadow: "0 4px 16px rgba(0,0,0,0.35)"
				}
			}, ...(workspaces ?? []).map((w) => h("label", {
				key: w.bucket,
				style: {
					display: "flex",
					alignItems: "center",
					gap: 6,
					padding: "3px 4px",
					cursor: "pointer",
					fontSize: 12
				}
			}, h("input", {
				type: "checkbox",
				checked: !laneV.hidden.has(w.bucket),
				onChange: () => toggleLaneHidden(w.bucket)
			}), h("span", { style: {
				width: 8,
				height: 8,
				borderRadius: "50%",
				flex: "0 0 auto",
				background: colorOfBucket(w.bucket)
			} }), h("span", null, bucketTail(w.bucket, workspaces)), h("span", { style: {
				color: DIM,
				fontFamily: MONO,
				marginLeft: "auto"
			} }, String(w.sessions)))), h("div", { style: {
				display: "flex",
				gap: 4,
				borderTop: "1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.25))",
				paddingTop: 6,
				marginTop: 4
			} }, h(P.Button, {
				variant: "ghost",
				size: "sm",
				onClick: () => setLanesHidden(/* @__PURE__ */ new Set())
			}, t("header.laneAll")), h(P.Button, {
				variant: "ghost",
				size: "sm",
				onClick: () => setLanesHidden(new Set((workspaces ?? []).map((w) => w.bucket)))
			}, t("header.laneNone")), h(P.Button, {
				variant: "ghost",
				size: "sm",
				onClick: () => setLanesHidden(new Set((workspaces ?? []).filter((w) => w.bucket !== sessionBucketRef.current).map((w) => w.bucket)))
			}, t("header.laneOnlyCurrent")))) : null) : null, (snap.unreadable ?? 0) > 0 ? h("span", { style: {
				color: MANUAL,
				fontSize: 11.5
			} }, t("stats.unreadable", { count: snap.unreadable ?? 0 })) : null, snap.partial === true ? h("span", { style: {
				color: DIM,
				fontSize: 11.5
			} }, t("stats.building", {
				done: snap.build?.done ?? 0,
				total: snap.build?.total ?? 0
			})) : null, msg !== null ? h("span", { style: {
				color: MANUAL,
				fontSize: 11.5
			} }, msg) : null, h("span", { style: {
				marginLeft: "auto",
				display: "inline-flex",
				alignItems: "center",
				gap: 6
			} }, activeGroup === void 0 && feed.items.length > 0 ? h("button", {
				type: "button",
				className: "st-rainbow-btn st-hit-target",
				"data-active": poolState !== null ? "true" : "false",
				title: poolState !== null ? t("toy.gravityPoolRestore") : t("toy.gravityPool"),
				onClick: toggleGravityPool
			}, poolState !== null ? t("toy.gravityPoolRestore") : t("toy.gravityPool")) : null, h(P.Button, {
				className: "st-hit-target",
				variant: "ghost",
				size: "sm",
				disabled: busy,
				onClick: () => {
					setPoolState(null);
					refresh();
					fetchWorkspaces().then((ws) => {
						if (ws !== null) setWorkspaces(ws);
					});
				}
			}, t("header.refresh")))), activeGroup !== void 0 ? h(MicroView, {
				group: activeGroup,
				initialFocusId: activeFocusId ?? activeGroup.head.id,
				sessionId,
				workspace,
				busy,
				t,
				ctx,
				openSession,
				onLink: (from, to) => {
					act("link", from, to);
				},
				onUnlink: (from, to) => {
					act("unlink", from, to);
				},
				onBack: returnToMacro
			}) : h("div", { style: {
				flex: "1 1 auto",
				minHeight: 0,
				display: "flex",
				flexDirection: "column",
				gap: 6
			} }, feed.heatmap.length > 0 ? h("div", { style: {
				flex: "0 0 auto",
				height: 24,
				display: "flex",
				alignItems: "center",
				gap: 6,
				padding: "0 6px",
				borderRadius: 6,
				background: "var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,0.05))"
			} }, h("div", { style: {
				flex: "1 1 auto",
				height: 18,
				display: "flex",
				alignItems: "flex-end",
				gap: 2,
				overflowX: "auto"
			} }, ...feed.heatmap.map((b) => h("button", {
				key: b.dateKey,
				type: "button",
				title: t("heatmap.dayTitle", {
					date: b.dateKey,
					count: b.count
				}),
				onClick: () => scrollToDay(b.dateKey),
				onMouseEnter: () => setHoverDay(b.dateKey),
				onMouseLeave: () => setHoverDay((cur) => cur === b.dateKey ? null : cur),
				style: {
					flex: "1 1 0",
					minWidth: 4,
					maxWidth: 14,
					height: Math.max(4, Math.round(b.intensity * 16)),
					border: "none",
					padding: 0,
					borderRadius: 2,
					overflow: "hidden",
					display: "flex",
					flexDirection: "column",
					cursor: "pointer",
					background: isGlobal ? "transparent" : ACCENT,
					opacity: hoverDay === b.dateKey ? 1 : isGlobal ? .85 : .25 + b.intensity * .7
				}
			}, ...isGlobal ? b.buckets.map((seg) => h("span", {
				key: seg.bucket,
				style: {
					flex: seg.count,
					width: "100%",
					background: colorOfBucket(seg.bucket)
				}
			})) : []))), h("span", { style: {
				flex: "0 0 auto",
				fontSize: 10.5,
				fontFamily: MONO,
				fontVariantNumeric: "tabular-nums",
				color: DIM
			} }, hoverDay ?? (feed.items[slice.start] !== void 0 ? dayKeyOf(newestFirst ? feed.items[slice.start].latestAt : feed.items[slice.start].earliestAt) : feed.heatmap[feed.heatmap.length - 1].dateKey))) : null, h("div", { style: {
				flex: "1 1 auto",
				minHeight: 0,
				position: "relative",
				display: "flex",
				flexDirection: "column"
			} }, h("div", {
				ref: feedViewportRef,
				onScroll: onFeedScroll,
				style: {
					flex: "1 1 auto",
					minHeight: 0,
					overflowY: poolState !== null ? "hidden" : "auto",
					overflowAnchor: "none",
					paddingRight: 8,
					userSelect: dragLink.draggingId !== null ? "none" : void 0,
					visibility: poolState !== null ? "hidden" : "visible"
				}
			}, feed.items.length === 0 ? h("div", { style: {
				color: DIM,
				fontSize: 12.5,
				padding: 16,
				textAlign: "center"
			} }, t("feed.empty")) : h("div", { style: { position: "relative" } }, slice.topPad > 0 ? h("div", { style: { height: slice.topPad } }) : null, ...feed.items.slice(slice.start, slice.end).map((group) => {
				const hasActive = sessionId !== void 0 && group.nodes.some((n) => n.id === sessionId);
				const accentBar = isGlobal ? "3px solid " + colorOfBucket(group.head.bucket) : void 0;
				const displayMs = newestFirst ? group.latestAt : group.earliestAt;
				if (group.isChain) {
					const isExpanded = dragLink.expandedChainId === group.id;
					const isDraggingSource = dragLink.draggingId === group.tail.id;
					const allArchived = group.nodes.every((n) => n.archived === true);
					const hasScheduled = group.nodes.some((n) => n.scheduled === true);
					const borderColor = isExpanded ? MANUAL : hasActive ? ACCENT : allArchived ? ARCHIVED_BORDER : group.awaitParent ? FIRST_NUDGE : group.awaitChild ? LAST_NUDGE : "var(--dsw-alias-border-l2, rgba(128,128,128,0.28))";
					const lineStyle = (hasActive || isExpanded || allArchived ? "1.5px " : "1px ") + (allArchived ? "dashed " : "solid ") + borderColor;
					return h("div", {
						key: group.id,
						"data-feed-id": group.id,
						"data-drop-chain-id": group.id,
						className: "st-feed-item",
						role: "button",
						tabIndex: 0,
						onPointerDown: (ev) => dragLink.startDrag(ev, group.tail),
						onClick: () => {
							if (dragLink.consumeSuppressClick()) return;
							enterMicro(group);
						},
						style: {
							height: isExpanded ? "auto" : 78,
							minHeight: 78,
							marginBottom: 8,
							boxSizing: "border-box",
							padding: "8px 10px",
							borderRadius: 8,
							cursor: "pointer",
							display: "flex",
							flexDirection: "column",
							justifyContent: "space-between",
							gap: isExpanded ? 6 : 0,
							opacity: isDraggingSource ? .35 : allArchived ? .82 : 1,
							border: lineStyle,
							borderLeft: accentBar ?? lineStyle,
							background: hasActive ? "var(--dsw-alias-interactive-bg-hover, rgba(59,130,246,0.08))" : "var(--st-surface-elevated)"
						}
					}, h("div", { style: {
						display: "flex",
						alignItems: "center",
						gap: 6,
						minWidth: 0
					} }, hasScheduled ? ClockIcon({ title: t("node.scheduled") }) : null, h("span", { style: {
						fontSize: 12.5,
						fontWeight: 600,
						flex: 1,
						minWidth: 0,
						overflow: "hidden",
						textOverflow: "ellipsis",
						whiteSpace: "nowrap"
					} }, (hasActive ? "● " : "") + (group.head.title ?? t("node.untitled"))), h(P.Tag, { tone: "neutral" }, t("feed.chainCount", { count: group.nodes.length })), group.branchCount > 0 ? h("span", { style: {
						fontSize: 11,
						color: BRANCH,
						fontFamily: MONO
					} }, "⑂ " + t("feed.branchCount", { count: group.branchCount })) : null), isExpanded ? h("div", { style: {
						display: "flex",
						flexWrap: "wrap",
						gap: 6,
						paddingTop: 4
					} }, ...group.nodes.map((node) => {
						const isTarget = dragLink.hoverTargetId === node.id;
						return h("div", {
							key: node.id,
							"data-drop-session-id": node.id,
							className: isTarget ? "st-drop-active" : void 0,
							style: {
								flex: "1 1 130px",
								minWidth: 110,
								maxWidth: "100%",
								padding: "5px 8px",
								borderRadius: 6,
								boxSizing: "border-box",
								border: node.archived === true ? "1.5px dashed var(--dsw-alias-border-l1, rgba(148, 163, 184, 0.55))" : "1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.32))",
								background: "var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,0.08))",
								display: "flex",
								flexDirection: "column",
								gap: 2
							}
						}, h("span", { style: {
							fontSize: 11.5,
							fontWeight: 500,
							overflow: "hidden",
							textOverflow: "ellipsis",
							whiteSpace: "nowrap"
						} }, node.title ?? t("node.untitled")), h("span", { style: {
							fontSize: 10,
							fontFamily: MONO,
							color: DIM
						} }, dayKeyOf(node.createdAt)));
					})) : h("div", { style: {
						display: "flex",
						alignItems: "center",
						justifyContent: "space-between",
						gap: 8
					} }, getMiniSvg(group), h("span", { style: {
						fontSize: 11,
						fontFamily: MONO,
						color: DIM,
						fontVariantNumeric: "tabular-nums"
					} }, dayKeyOf(displayMs))));
				}
				const n = group.head;
				const isTarget = dragLink.hoverTargetId === n.id;
				const isDraggingSource = dragLink.draggingId === n.id;
				const isArch = n.archived === true;
				const rowBorder = (hasActive || isArch ? "1.5px " : "1px ") + (isArch ? "dashed " : "solid ") + (hasActive ? ACCENT : isArch ? ARCHIVED_BORDER : "var(--dsw-alias-border-l2, rgba(128,128,128,0.22))");
				return h("div", {
					key: group.id,
					"data-feed-id": group.id,
					"data-drop-session-id": n.id,
					className: "st-feed-item" + (isTarget ? " st-drop-active" : ""),
					role: "button",
					tabIndex: 0,
					title: t("node.hint"),
					onPointerDown: (ev) => dragLink.startDrag(ev, n),
					onClick: () => {
						if (dragLink.consumeSuppressClick()) return;
						enterMicro(group);
					},
					onDoubleClick: () => openSession(n.id),
					style: {
						height: 38,
						marginBottom: 6,
						boxSizing: "border-box",
						padding: "0 10px",
						borderRadius: 7,
						cursor: "pointer",
						display: "flex",
						alignItems: "center",
						gap: 6,
						opacity: isDraggingSource ? .35 : isArch ? .82 : 1,
						border: rowBorder,
						borderLeft: accentBar ?? rowBorder,
						background: hasActive ? "var(--dsw-alias-interactive-bg-hover, rgba(59,130,246,0.08))" : "transparent"
					}
				}, n.scheduled === true ? ClockIcon({ title: t("node.scheduled") }) : null, h("span", { style: {
					fontSize: 12,
					fontWeight: hasActive ? 600 : 400,
					flex: 1,
					minWidth: 0,
					overflow: "hidden",
					textOverflow: "ellipsis",
					whiteSpace: "nowrap"
				} }, (hasActive ? "● " : "") + (n.title ?? t("node.untitled"))), n.handoffUsed || n.seeded && n.forkMarkerSeq == null ? h(P.Tag, { tone: "info" }, "handoff") : n.forkMarkerSeq != null ? h(P.Tag, { tone: "neutral" }, "fork") : null, h("span", { style: {
					fontSize: 11,
					fontFamily: MONO,
					color: DIM,
					fontVariantNumeric: "tabular-nums",
					flex: "0 0 auto"
				} }, fmt(sortBy === "createdAt" ? n.createdAt : n.lastAt)));
			}), slice.bottomPad > 0 ? h("div", { style: { height: slice.bottomPad } }) : null)), poolState !== null ? h(GravityPoolOverlay, {
				items: poolState.items,
				width: poolState.width,
				height: poolState.height,
				rewinding: poolState.rewinding,
				onRewindComplete: () => setPoolState(null)
			}) : null), h(DragOverlay, {
				drag: dragLink.activeDrag,
				snapBack: dragLink.snapBack,
				nodesById,
				t
			})));
		}
		function TabTitle(props) {
			const { sessionId } = props;
			const t = props.t ?? T;
			const [bucket, setBucket] = useState(viewBucket.value);
			useEffect(() => subscribeViewBucket(() => setBucket(viewBucket.value)), []);
			const [archMode, setArchMode] = useState(archiveView.value);
			useEffect(() => subscribeArchiveView(() => setArchMode(archiveView.value)), []);
			const [laneV, setLaneVState] = useState(laneView.value);
			useEffect(() => subscribeLaneView(() => setLaneVState(laneView.value)), []);
			const [, setStoreRev] = useState(0);
			useEffect(() => subscribeSnapshot(() => setStoreRev((r) => r + 1)), []);
			const workspace = bucket ?? void 0;
			const key = listUrl(workspace, sessionId);
			const snap = getSharedSnapshot(key);
			useEffect(() => {
				if (workspace === void 0 && sessionId === void 0) return;
				if (getSharedSnapshot(key) !== void 0) return;
				const ctrl = new AbortController();
				const tid = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
				fetch(key, { signal: ctrl.signal }).then((r) => r.json()).then((data) => {
					if (data?.ok === true) setSharedSnapshot(key, data);
				}).catch(() => {}).finally(() => clearTimeout(tid));
				return () => {
					ctrl.abort();
					clearTimeout(tid);
				};
			}, [
				key,
				workspace,
				sessionId
			]);
			const count = snap?.ok === true ? (snap.sessions ?? []).filter((n) => !(archMode === "hide" && n.archived === true) && !(bucket === "__global__" && laneV.hidden.has(n.bucket))).length : 0;
			return h("span", null, t("panel.title") + (count > 0 ? t("fmt.count", { count }) : ""));
		}
		const inject = [
			"slots",
			"sidebarRightTabs",
			"uiWorkspace",
			"locale"
		];
		function apply(ctx) {
			ctx.effect(() => installPanelStyles(), "session-timeline: scoped styles");
			const localeSrv = ctx.locale;
			if (localeSrv !== void 0) {
				ctx.effect(() => localeSrv.register(NS, dictionaries), "session-timeline: dictionaries");
				T = localeSrv.bind(NS);
			}
			const t = T;
			const seat = localeSrv !== void 0 ? { locale: NS } : {};
			const openSession = (id) => {
				try {
					ctx.uiWorkspace?.openSession(id);
				} catch {}
			};
			const Panel = (props) => h(PanelBoundary, null, h(PanelBody, {
				sessionId: props.sessionId,
				openSession,
				ctx,
				t: props.t ?? T
			}));
			ctx.effect(() => ctx.sidebarRightTabs.register({
				id: TAB_ID,
				kind: TAB_KIND,
				priority: "extension",
				title: () => t("panel.title"),
				guide: [{
					id: "session-timeline",
					order: 91,
					title: () => t("panel.title"),
					description: () => t("guide.description"),
					icon: P.IconBranchOutlineRegular
				}]
			}), "session-timeline: tab type");
			ctx.effect(() => ctx.slots.inject("sidebar.right.pane.tab", () => ctx.slots.register({
				name: "sidebar.right.pane.tab",
				key: TAB_ID,
				...seat
			}, Panel)), "session-timeline: tab body");
			ctx.effect(() => ctx.slots.inject("sidebar.right.pane.tab.title", () => ctx.slots.register({
				name: "sidebar.right.pane.tab.title",
				key: TAB_ID,
				...seat
			}, TabTitle)), "session-timeline: tab title");
		}
		//#endregion
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});

//# sourceMappingURL=client.js.map