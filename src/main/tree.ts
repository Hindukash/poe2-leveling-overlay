import { getNodeLookup, getTreeData, getTreeTemplate } from '../shared/pob/treeLoader';
import type { LiteBuild } from './types';

export interface TreePayload {
  svg: string;
  viewBox: { x: number; y: number; w: number; h: number };
  specTitles: string[];
  specIndex: number;
  activeNodes: string[];      // allocated in the chosen spec and the one before it
  addedNodes: string[];       // new in the chosen spec compared to the previous spec
  activeConnections: string[];
  addedConnections: string[];
  ascendancyKey: string | null;
  highlights: { id: string; name: string; kind: string; stats: string[]; isNew: boolean }[];
}

/** Builds everything the tree window needs to draw one tree spec of the active build. */
export function buildTreePayload(build: LiteBuild, specIndex: number): TreePayload | null {
  if (!build.treeSpecs.length) return null;
  const index = Math.max(0, Math.min(specIndex, build.treeSpecs.length - 1));
  const version = build.treeVersion;
  const template = getTreeTemplate(version);
  const lookup = getNodeLookup(version);
  const data = getTreeData(version);

  const current = new Set(build.treeSpecs[index].nodes.map(String));
  const previous = new Set(index > 0 ? build.treeSpecs[index - 1].nodes.map(String) : []);
  const added = new Set([...current].filter((n) => !previous.has(n)));
  const kept = [...current].filter((n) => !added.has(n));

  const activeConnections: string[] = [];
  const addedConnections: string[] = [];
  for (const graph of data.graphs) {
    for (const c of graph.connections) {
      if (!current.has(c.a) || !current.has(c.b)) continue;
      const id = `c${c.a}-${c.b}`;
      (added.has(c.a) || added.has(c.b) ? addedConnections : activeConnections).push(id);
    }
  }

  let ascendancyKey: string | null = null;
  for (const [key, asc] of Object.entries(data.ascendancies)) {
    const nodes = data.graphs[asc.graphIndex]?.nodes || {};
    if ([...current].some((n) => n !== asc.startNodeId && nodes[n])) { ascendancyKey = key; break; }
  }

  const highlights = [...current]
    .map((id) => ({ id, node: lookup[id] }))
    .filter(({ node }) => node && (node.k === 'Notable' || node.k === 'Keystone'))
    .map(({ id, node }) => ({ id, name: node.text, kind: node.k, stats: node.stats || [], isNew: added.has(id) }))
    .sort((a, b) => Number(b.isNew) - Number(a.isNew) || a.name.localeCompare(b.name));

  return {
    svg: template.svg,
    viewBox: template.viewBox,
    specTitles: build.treeSpecs.map((t) => t.title),
    specIndex: index,
    activeNodes: kept,
    addedNodes: [...added],
    activeConnections,
    addedConnections,
    ascendancyKey,
    highlights,
  };
}
