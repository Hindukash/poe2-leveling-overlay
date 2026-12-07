import { randomUUID } from 'crypto';
import type { CharacterProfile, Settings } from './types';

/*
 * The "live" fields in Settings (guide.currentAct, guide.completed, questsChecked, character,
 * lastZone, activeBuildId, pinned*) always belong to the active character. Switching saves them
 * into that character's profile and loads the other one's, so the rest of the app doesn't change.
 */

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function capture(s: Settings): Omit<CharacterProfile, 'id' | 'seenOnly'> {
  return {
    name: s.character.name,
    className: s.character.className,
    level: s.character.level,
    currentAct: s.guide.currentAct,
    completed: [...s.guide.completed],
    questsChecked: [...s.questsChecked],
    lastZone: s.lastZone,
    activeBuildId: s.activeBuildId,
    pinnedSkillSet: s.pinnedSkillSet,
    pinnedTreeSpec: s.pinnedTreeSpec,
    updatedAt: Date.now(),
  };
}

function apply(s: Settings, p: CharacterProfile) {
  s.character = { name: p.name, className: p.className, level: p.level };
  s.guide.currentAct = p.currentAct;
  s.guide.completed = [...p.completed];
  s.questsChecked = [...p.questsChecked];
  s.lastZone = p.lastZone;
  s.activeBuildId = p.activeBuildId && s.builds.some((b) => b.id === p.activeBuildId) ? p.activeBuildId : null;
  s.pinnedSkillSet = p.pinnedSkillSet;
  s.pinnedTreeSpec = p.pinnedTreeSpec;
  s.activeCharacterId = p.id;
}

function blank(name = '', className = '', level = 1): CharacterProfile {
  return {
    id: randomUUID(), name, className, level, currentAct: 0, completed: [], questsChecked: [],
    lastZone: null, activeBuildId: null, pinnedSkillSet: null, pinnedTreeSpec: null, updatedAt: Date.now(),
  };
}

/** Live fields back to "no character": nothing to track until the log says who you are. */
function clearLive(s: Settings) {
  s.character = { name: '', className: '', level: 1 };
  s.guide.currentAct = 0;
  s.guide.completed = [];
  s.questsChecked = [];
  s.lastZone = null;
  s.activeBuildId = null;
  s.pinnedSkillSet = null;
  s.pinnedTreeSpec = null;
  s.activeCharacterId = null;
}

const isEmptyProfile = (c: CharacterProfile) =>
  !c.name && c.currentAct === 0 && c.completed.length === 0 && c.questsChecked.length === 0 && !c.activeBuildId;

/**
 * App start: save whatever is live into its profile, drop unnamed profiles with no progress
 * (the old automatic "New character"), and start with no character loaded. The log then tells
 * us: a brand new character starts in The Riverbank, and known ones show up when they level.
 */
export function startWithoutCharacter(s: Settings) {
  const live = capture(s);
  const active = s.characters.find((c) => c.id === s.activeCharacterId);
  if (active) syncActive(s);
  else if (live.name || live.currentAct > 0 || live.completed.length) {
    s.characters.push({ ...live, id: randomUUID() }); // progress from before profiles existed
  }
  s.characters = s.characters.filter((c) => !isEmptyProfile(c));
  clearLive(s);
}

/** Entering The Riverbank at area level 1 with no character loaded = a brand new character. */
export function onNewCharacterStart(s: Settings): boolean {
  if (s.activeCharacterId) return false;
  createCharacter(s);
  return true;
}

/** A death line names a character: switch to it if it's one of yours and none is loaded. */
export function onNamedInLog(s: Settings, name: string): boolean {
  if (s.activeCharacterId) return false;
  const known = s.characters.find((c) => sameName(c.name, name) && !c.seenOnly);
  return known ? switchTo(s, known.id) : false;
}

/** Saves the live fields into the active profile (call before reading the list). */
export function syncActive(s: Settings) {
  const i = s.characters.findIndex((c) => c.id === s.activeCharacterId);
  if (i >= 0) s.characters[i] = { ...s.characters[i], ...capture(s), seenOnly: false };
}

export function switchTo(s: Settings, id: string): boolean {
  if (id === s.activeCharacterId) return false;
  const target = s.characters.find((c) => c.id === id);
  if (!target) return false;
  syncActive(s);
  apply(s, { ...target, seenOnly: false });
  target.seenOnly = false;
  return true;
}

export function createCharacter(s: Settings, name = ''): CharacterProfile {
  const p = blank(name.trim().slice(0, 40));
  s.characters.push(p);
  switchTo(s, p.id);
  return p;
}

export function renameCharacter(s: Settings, id: string, name: string) {
  const p = s.characters.find((c) => c.id === id);
  if (!p) return;
  p.name = name.trim().slice(0, 40);
  if (id === s.activeCharacterId) s.character.name = p.name;
}

export function deleteCharacter(s: Settings, id: string) {
  if (id === s.activeCharacterId) clearLive(s); // back to "no character"
  s.characters = s.characters.filter((c) => c.id !== id);
}

/**
 * A "<name> (<class>) is now level N" line arrived. Decides which character it belongs to.
 *  - Known character (that you've played): switch to it.
 *  - Active character has no name yet: it's you, take the name.
 *  - Unknown name at level 2: you just made a new character, so create it and switch.
 *  - Unknown name at a higher level: could be a party member, so it's only added to the
 *    list (marked "seen") and never switched to automatically. Pick it once to make it yours.
 *  - No character loaded: the line is you (solo play), so switch to it or create it.
 * Returns true when the active character changed.
 */
export function onLevelUp(s: Settings, name: string, className: string, level: number): boolean {
  const active = s.characters.find((c) => c.id === s.activeCharacterId);
  let switched = false;

  if (!active) {
    const known = s.characters.find((c) => sameName(c.name, name));
    if (known) switched = switchTo(s, known.id);
    else {
      const p = blank(name, className, level);
      s.characters.push(p);
      switched = switchTo(s, p.id);
    }
  }

  // A character named by its first level-up has the name only in the live fields until the
  // next switch or restart, so compare against the live name when the profile has none yet.
  const activeName = active ? active.name || s.character.name : '';
  if (active && !sameName(activeName, name)) {
    const known = s.characters.find((c) => sameName(c.name, name));
    if (known && !known.seenOnly) {
      switched = switchTo(s, known.id);
    } else if (!active.name && !s.character.name) {
      s.character.name = name; // unnamed active character is you
    } else if (known) {
      known.level = Math.max(known.level, level);
      known.className = className;
      return false;
    } else if (level <= 2) {
      const p = blank(name, className, level);
      s.characters.push(p);
      switched = switchTo(s, p.id);
    } else {
      s.characters.push({ ...blank(name, className, level), seenOnly: true });
      return false;
    }
  }

  // Keep the stored spelling if it only differs in letter case.
  const keep = s.character.name && sameName(s.character.name, name) ? s.character.name : name;
  s.character = { name: keep, className, level };
  return switched;
}
