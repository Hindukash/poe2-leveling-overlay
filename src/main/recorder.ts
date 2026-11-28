import * as fs from 'fs';
import * as path from 'path';
import type { LogEvent } from './clientLog';
import { campaignGroup, isBuiltInZone, isIgnoredArea, lookupZone, GuideAct, GuideStep } from './guide';

/** One line in a recording file (JSON Lines: one event per line). */
export type RecordedEvent =
  | { t: number; kind: 'session'; startedAt: number }
  | { t: number; kind: 'zone'; code: string; areaLevel: number; name: string | null }
  | { t: number; kind: 'level'; level: number; className: string }
  | { t: number; kind: 'death'; zone: string | null }
  | { t: number; kind: 'dialogue'; speaker: string; text: string; zone: string | null }
  | { t: number; kind: 'note'; text: string; zone: string | null };

export interface RecordingSummary {
  file: string;
  startedAt: number;
  endedAt: number;
  zones: number;          // zone entries
  uniqueZones: number;
  unknownZones: string[]; // campaign codes not in the built-in zone list (new content)
  deaths: number;
  notes: number;
  levelFrom: number;
  levelTo: number;
}

/**
 * Saves the play session to %APPDATA%/poe2-leveling-overlay/recordings/<date>.jsonl.
 * A file is only created once something happens, so idle app starts leave no empty files.
 */
export class Recorder {
  private file: string | null = null;
  private currentZone: string | null = null;

  constructor(private readonly dir: string) {}

  folder() {
    fs.mkdirSync(this.dir, { recursive: true });
    return this.dir;
  }

  private write(event: RecordedEvent) {
    if (!this.file) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      this.file = path.join(this.folder(), `session-${stamp}.jsonl`);
      fs.appendFileSync(this.file, JSON.stringify({ t: Date.now(), kind: 'session', startedAt: Date.now() }) + '\n');
    }
    fs.appendFileSync(this.file, JSON.stringify(event) + '\n');
  }

  record(event: LogEvent) {
    // Wall-clock time when the line was seen (the log is read twice a second), so every
    // event, notes included, is on the same clock.
    const t = Date.now();
    try {
      if (event.kind === 'zone') {
        if (isIgnoredArea(event.areaCode)) return;
        this.currentZone = event.areaCode.toLowerCase();
        this.write({ t, kind: 'zone', code: this.currentZone, areaLevel: event.areaLevel, name: lookupZone(event.areaCode)?.name ?? null });
      } else if (event.kind === 'level') {
        this.write({ t, kind: 'level', level: event.level, className: event.className });
      } else if (event.kind === 'death') {
        this.write({ t, kind: 'death', zone: this.currentZone });
      } else if (event.kind === 'dialogue') {
        this.write({ t, kind: 'dialogue', speaker: event.speaker, text: event.text, zone: this.currentZone });
      }
    } catch (err) {
      console.error('[Recorder] write failed', err);
    }
  }

  note(text: string) {
    const clean = text.trim().slice(0, 300);
    if (clean) this.write({ t: Date.now(), kind: 'note', text: clean, zone: this.currentZone });
  }

  /** Starts a new file next time something is recorded. */
  newSession() {
    this.file = null;
  }

  list(): RecordingSummary[] {
    if (!fs.existsSync(this.dir)) return [];
    return fs.readdirSync(this.dir)
      .filter((f) => f.endsWith('.jsonl'))
      .map((f) => summarize(path.join(this.dir, f)))
      .filter((s): s is RecordingSummary => s !== null)
      .sort((a, b) => b.startedAt - a.startedAt);
  }

  read(file: string): RecordedEvent[] {
    // Only files inside the recordings folder can be read.
    const full = path.resolve(this.dir, path.basename(file));
    return readEvents(full);
  }

  delete(file: string) {
    const full = path.resolve(this.dir, path.basename(file));
    if (full === this.file) this.file = null;
    if (fs.existsSync(full)) fs.unlinkSync(full);
  }
}

export function readEvents(file: string): RecordedEvent[] {
  try {
    return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((line) => {
      try { return [JSON.parse(line) as RecordedEvent]; } catch { return []; }
    });
  } catch {
    return [];
  }
}

function summarize(file: string): RecordingSummary | null {
  const events = readEvents(file);
  if (events.length < 2) return null;
  const zones = events.filter((e) => e.kind === 'zone') as Extract<RecordedEvent, { kind: 'zone' }>[];
  const levels = events.filter((e) => e.kind === 'level') as Extract<RecordedEvent, { kind: 'level' }>[];
  const unknown = new Set(zones.filter((z) => campaignGroup(z.code) && !isBuiltInZone(z.code)).map((z) => z.code));
  return {
    file: path.basename(file),
    startedAt: events[0].t,
    endedAt: events[events.length - 1].t,
    zones: zones.length,
    uniqueZones: new Set(zones.map((z) => z.code)).size,
    unknownZones: [...unknown],
    deaths: events.filter((e) => e.kind === 'death').length,
    notes: events.filter((e) => e.kind === 'note').length,
    levelFrom: levels.length ? levels[0].level - 1 : 0,
    levelTo: levels.length ? levels[levels.length - 1].level : 0,
  };
}

/**
 * Turns recordings into draft guide acts for any act/interlude the current guide doesn't cover.
 * Each first visit to a zone becomes a "Go to X" step, and your notes become steps in the zone
 * where you wrote them. Repeat visits (going back to town etc.) are left out.
 */
export function draftActsFromRecordings(sessions: RecordedEvent[][], existingActs: GuideAct[], nameFor: (code: string) => string): GuideAct[] {
  const covered = new Set<string>();
  for (const act of existingActs) for (const s of act.steps) {
    const g = campaignGroup(s.zoneId);
    if (g) covered.add(g.key);
  }

  const acts = new Map<string, { group: NonNullable<ReturnType<typeof campaignGroup>>; steps: GuideStep[]; visited: Set<string> }>();
  for (const events of sessions) {
    let prev: string | null = null;
    for (const e of events) {
      if (e.kind === 'zone') {
        const group = campaignGroup(e.code);
        if (group && !covered.has(group.key)) {
          let act = acts.get(group.key);
          if (!act) { act = { group, steps: [], visited: new Set() }; acts.set(group.key, act); }
          if (!act.visited.has(e.code)) {
            act.visited.add(e.code);
            // The step lives in the zone you came from, and points to the new zone.
            const from = prev && campaignGroup(prev)?.key === group.key ? prev : e.code;
            act.steps.push({
              id: `rec-${e.code}`,
              type: from === e.code ? 'waypoint' : 'navigation',
              zone: nameFor(from),
              zoneId: from,
              nextZoneId: from === e.code ? undefined : e.code,
              description: from === e.code ? `Arrive in ${nameFor(e.code)}` : `Go to ${nameFor(e.code)}`,
              hint: `Zone level ${e.areaLevel}`,
            });
          }
        }
        prev = e.code;
      } else if (e.kind === 'note' && e.zone) {
        const group = campaignGroup(e.zone);
        const act = group && acts.get(group.key);
        if (!act) continue;
        // Put the note before the step that leaves this zone, so it's read while you're there.
        const leaveIdx = act.steps.findIndex((s) => s.zoneId === e.zone && s.nextZoneId);
        const step: GuideStep = { id: `rec-note-${e.t}`, type: 'note', zone: nameFor(e.zone), zoneId: e.zone, description: e.text };
        if (leaveIdx === -1) act.steps.push(step); else act.steps.splice(leaveIdx, 0, step);
      }
    }
  }

  return [...acts.values()]
    .filter((a) => a.steps.length > 0)
    .sort((a, b) => (a.group.kind === b.group.kind ? a.group.n - b.group.n : a.group.kind === 'act' ? -1 : 1))
    .map((a) => ({
      actNumber: a.group.kind === 'act' ? a.group.n : 4 + a.group.n,
      actName: `${a.group.kind === 'act' ? 'Act' : 'Interlude'} ${a.group.n} (recorded draft)`,
      steps: a.steps,
    }));
}
