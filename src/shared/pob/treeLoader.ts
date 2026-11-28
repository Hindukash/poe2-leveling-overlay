/**
 * PoE2-only passive tree loader (replaces XileHUD's PoE1+PoE2 loader).
 * The PoE1 lookups are kept as empty objects so the copied PoB parser compiles.
 */

import { SkillTreeData, NodeLookup, buildTemplate } from './treeSvg';
import treePoe2Legacy from '../../data/trees/poe2_processed.json';
import treePoe2v44 from '../../data/trees/poe2_4.4_processed.json';

const legacyData = treePoe2Legacy as unknown as SkillTreeData;
const v44Data = treePoe2v44 as unknown as SkillTreeData;

const flatten = (tree: SkillTreeData): NodeLookup =>
  Object.assign({}, ...tree.graphs.map((graph) => graph.nodes));

export const nodeLookupPoe2Legacy: NodeLookup = flatten(legacyData);
export const nodeLookupPoe2v44: NodeLookup = flatten(v44Data);
export const nodeLookupPoe2 = nodeLookupPoe2v44;

// Not used (PoE1). Present only to satisfy the shared parser's imports.
export const nodeLookup326: NodeLookup = {};
export const nodeLookup327: NodeLookup = {};
export const nodeLookup328: NodeLookup = {};

export type TreeVersion = 'legacy' | 'v4.4';

const templateCache: Partial<Record<TreeVersion, ReturnType<typeof buildTemplate>>> = {};

/** SVG template is built lazily: only when the tree window is opened. */
export function getTreeTemplate(version: TreeVersion) {
  if (!templateCache[version]) {
    templateCache[version] = version === 'legacy'
      ? buildTemplate(legacyData, nodeLookupPoe2Legacy)
      : buildTemplate(v44Data, nodeLookupPoe2v44);
  }
  return templateCache[version]!;
}

export function getTreeData(version: TreeVersion): SkillTreeData {
  return version === 'legacy' ? legacyData : v44Data;
}

export function getNodeLookup(version: TreeVersion): NodeLookup {
  return version === 'legacy' ? nodeLookupPoe2Legacy : nodeLookupPoe2v44;
}

/** Same rules as XileHUD: site imports use the new tree, old PoB URLs (v<=4) use legacy. */
export function detectPoe2TreeVersion(
  allocatedNodes: number[],
  buildSource?: 'pob' | 'mobalytics' | 'maxroll',
  pobUrlVersion?: number
): { nodeLookup: NodeLookup; treeData: SkillTreeData; version: TreeVersion } {
  const pick = (version: TreeVersion) => ({ nodeLookup: getNodeLookup(version), treeData: getTreeData(version), version });

  if (!allocatedNodes || allocatedNodes.length === 0) return pick('v4.4');
  if (buildSource === 'mobalytics' || buildSource === 'maxroll') return pick('v4.4');
  if (buildSource === 'pob' && pobUrlVersion !== undefined) return pick(pobUrlVersion <= 4 ? 'legacy' : 'v4.4');

  const hasNewTreeNodes = allocatedNodes.some((id) => nodeLookupPoe2v44[String(id)] && !nodeLookupPoe2Legacy[String(id)]);
  if (hasNewTreeNodes) return pick('v4.4');
  const allInLegacyOnly = allocatedNodes.every((id) => nodeLookupPoe2Legacy[String(id)] && !nodeLookupPoe2v44[String(id)]);
  return pick(allInLegacyOnly ? 'legacy' : 'v4.4');
}
