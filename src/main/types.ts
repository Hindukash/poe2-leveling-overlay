// Shared data shapes for the main process. The renderer keeps a matching copy in src/renderer/common.ts.

export type BuildSource = 'pob' | 'maxroll' | 'mobalytics';

export interface LiteGem { name: string; support: boolean; level?: number }
export interface LiteGemGroup { label: string; gems: LiteGem[] }
export interface LiteSkillSet { title: string; groups: LiteGemGroup[] }
export interface LiteTreeSpec { title: string; nodes: number[] }
export interface LiteNote { title: string; content: string }

export interface LiteBuild {
  id: string;
  name: string;
  source: BuildSource;
  origin: string; // URL or "PoB code"
  className: string;
  ascendancy: string;
  importedAt: number;
  skillSets: LiteSkillSet[];
  treeSpecs: LiteTreeSpec[];
  treeVersion: 'legacy' | 'v4.4';
  notes: LiteNote[];
}

export interface Appearance {
  preset: string;
  fontFamily: string;
  fontSize: number;       // px
  lineHeight: number;     // multiplier
  textColor: string;
  mutedColor: string;
  accentColor: string;
  currentColor: string;   // highlight for the current step
  bgColor: string;
  bgOpacity: number;      // 0-100
  windowOpacity: number;  // 0-100, whole window including text
  textOutline: boolean;   // dark outline behind text for readability
  boldText: boolean;
  compact: boolean;
  typeRingColors: boolean; // colour step rings by step type (off = all the same colour)
  cornerRadius: number;
}

export interface Hotkeys {
  toggleOverlay: string;
  clickThrough: string;
  nextStep: string;
  prevStep: string;
  toggleTree: string;
  openSettings: string;
  addNote: string;
}

export interface GuideSettings {
  currentAct: number;     // index into acts
  completed: string[];    // step ids
  autoAdvance: boolean;
  catchUp: boolean;       // also complete skipped zones if you run ahead
  showHints: boolean;
  showOptional: boolean;
  showCompleted: boolean;
  upcomingCount: number;  // how many upcoming steps to list
  record: boolean;        // save the play session (zones, levels, deaths, notes) for later
}

export interface CharacterProfile {
  id: string;
  name: string;           // '' until the log tells us
  className: string;
  level: number;
  currentAct: number;
  completed: string[];
  questsChecked: string[];
  lastZone: { id: string; name: string; act: number } | null;
  activeBuildId: string | null;
  pinnedSkillSet: number | null;
  pinnedTreeSpec: number | null;
  updatedAt: number;
  seenOnly?: boolean;     // seen in the log (maybe a party member), never switched to automatically
}

export interface Settings {
  clientTxtPath: string;
  appearance: Appearance;
  hotkeys: Hotkeys;
  guide: GuideSettings;
  builds: LiteBuild[];
  activeBuildId: string | null;
  pinnedSkillSet: number | null;   // null = auto by act/level
  pinnedTreeSpec: number | null;
  questsChecked: string[];
  character: { name: string; className: string; level: number };
  lastZone: { id: string; name: string; act: number } | null;
  characters: CharacterProfile[];
  activeCharacterId: string | null;
  overlayTab: 'guide' | 'gems' | 'notes' | 'rewards';
  overlayBounds: { x: number; y: number; width: number; height: number } | null;
  treeBounds: { x: number; y: number; width: number; height: number } | null;
}
