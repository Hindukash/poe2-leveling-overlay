// Overlay window: act guide, gems, notes and quest rewards.

let ovStatic: StaticData;
let ovSnap: Snapshot;
let ovExpanded = false;   // "show more steps"
let ovNoteIndex = 0;
let ovShowAllRewards = false;

async function ovInit() {
  ovStatic = await api.invoke<StaticData>('static:get');
  ovSnap = await api.invoke<Snapshot>('state:get');
  api.on('state', async (snap: Snapshot) => {
    // The guide was updated/imported: fetch the new acts before drawing.
    if (snap.guide.version !== ovSnap.guide.version) ovStatic = await api.invoke<StaticData>('static:get');
    ovSnap = snap; ovRender();
  });

  $('#actPrev').onclick = () => api.invoke('guide:setAct', ovSnap.settings.guide.currentAct - 1);
  $('#actNext').onclick = () => api.invoke('guide:setAct', ovSnap.settings.guide.currentAct + 1);
  $('#btnTree').onclick = () => api.invoke('window:toggleTree');
  $('#btnSettings').onclick = () => api.invoke('window:openSettings');
  $('#btnHide').onclick = () => api.invoke('window:hideOverlay');
  document.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) => {
    b.onclick = () => api.invoke('settings:patch', { overlayTab: b.dataset.tab });
  });

  // Clicks inside the content are handled by delegation, so re-rendering never loses handlers.
  $('#content').addEventListener('click', ovOnContentClick);
  $('#charBtn').onclick = (e) => {
    e.stopPropagation();
    const menu = $('#charMenu');
    menu.classList.toggle('hidden');
    if (!menu.classList.contains('hidden')) ovRenderCharMenu();
  };
  $('#charMenu').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-char]');
    if (!b) return;
    const id = b.dataset.char!;
    if (id === '__new') api.invoke('char:new');
    else if (id === '__manage') api.invoke('window:openSettings', 'general');
    else api.invoke('char:switch', id);
    $('#charMenu').classList.add('hidden');
  });
  document.addEventListener('click', (e) => {
    if (!(e.target as HTMLElement).closest('#charMenu')) $('#charMenu').classList.add('hidden');
  });
  ovSetupGrip();
  ovRender();
}

function ovOnContentClick(e: MouseEvent) {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
  if (!el) return;
  const s = ovSnap.settings;
  const act = el.dataset.action;
  const arg = el.dataset.arg;
  if (act === 'step' && arg) api.invoke('guide:toggleStep', arg);
  if (act === 'more') { ovExpanded = !ovExpanded; ovRender(); }
  if (act === 'quest' && arg) api.invoke('quests:toggle', arg);
  if (act === 'allRewards') { ovShowAllRewards = !ovShowAllRewards; ovRender(); }
  if (act === 'import') api.invoke('window:openSettings', 'builds');
  if (act === 'setAuto') api.invoke('settings:patch', { pinnedSkillSet: null });
  if (act === 'setPrev' || act === 'setNext') {
    const build = ovSnap.activeBuild;
    if (!build) return;
    const n = build.skillSets.length;
    const cur = s.pinnedSkillSet ?? ovSnap.auto.skillSet;
    const next = (cur + (act === 'setNext' ? 1 : -1) + n) % n;
    api.invoke('settings:patch', { pinnedSkillSet: next });
  }
  if (act === 'notePrev' || act === 'noteNext') {
    const n = ovSnap.activeBuild?.notes.length || 1;
    ovNoteIndex = (ovNoteIndex + (act === 'noteNext' ? 1 : -1) + n) % n;
    ovRender();
  }
}

function ovRender() {
  if (!ovSnap || !ovStatic) return;
  const s = ovSnap.settings;
  applyAppearance(s.appearance);

  const act = ovStatic.acts[s.guide.currentAct];
  const done = new Set(s.guide.completed);
  $('#actTitle').textContent = act ? actLabel(act) : '';
  $('#recDot').classList.toggle('hidden', !s.guide.record);
  $('#zoneLabel').textContent = s.lastZone ? `📍 ${s.lastZone.name}` : 'Waiting for zone…';
  $('#charBtn').textContent = s.activeCharacterId
    ? `👤 ${charName(s.character)}${s.character.level > 1 ? ` · Lv ${s.character.level}` : ''} ▾`
    : '👤 No character ▾';
  if (!$('#charMenu').classList.contains('hidden')) ovRenderCharMenu();
  const total = act?.steps.length || 1;
  const doneCount = act ? act.steps.filter((st) => done.has(st.id)).length : 0;
  ($('#progressBar') as HTMLElement).style.width = `${Math.round((doneCount / total) * 100)}%`;

  document.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === s.overlayTab));

  const banner = $('#banner');
  const messages: string[] = [];
  if (ovSnap.status.clickThrough) messages.push(`Click-through is on: press ${esc(s.hotkeys.clickThrough)} to use the overlay again.`);
  if (!ovSnap.status.clientTxt.ok) messages.push(`Zone tracking off: ${esc(ovSnap.status.clientTxt.message)}`);
  for (const err of ovSnap.status.hotkeyErrors) messages.push(`Hotkey problem: ${esc(err)}`);
  if (ovSnap.update?.state === 'ready') messages.push(`Update ${esc(ovSnap.update.version || '')} is ready: right-click the tray icon → Restart to update (or it installs when you quit).`);
  banner.innerHTML = messages.join('<br>');
  banner.classList.toggle('hidden', messages.length === 0);

  const content = $('#content');
  if (s.overlayTab === 'guide' && !s.activeCharacterId) content.innerHTML = `<div class="empty">No character loaded.<br><br>
    <b>New character:</b> just start playing. It's picked up when you arrive in The Riverbank, and named at your first level-up.<br><br>
    <b>Existing character:</b> pick it from 👤 above, or keep playing and it's picked up at its next level-up.</div>`;
  else if (s.overlayTab === 'guide') content.innerHTML = ovGuideHtml(act, done);
  else if (s.overlayTab === 'gems') content.innerHTML = ovGemsHtml();
  else if (s.overlayTab === 'notes') content.innerHTML = ovNotesHtml();
  else content.innerHTML = ovRewardsHtml();

  // Keep the current step in view.
  if (s.overlayTab === 'guide') content.querySelector('.step.current')?.scrollIntoView({ block: 'nearest' });
}

function ovRenderCharMenu() {
  const s = ovSnap.settings;
  const actName = (i: number) => { const a = ovStatic.acts[i]; return a ? actLabel(a) : ''; };
  const sorted = [...s.characters].sort((a, b) => Number(!!a.seenOnly) - Number(!!b.seenOnly) || b.updatedAt - a.updatedAt);
  $('#charMenu').innerHTML = sorted.map((c) => {
    const active = c.id === s.activeCharacterId;
    const level = active ? s.character.level : c.level;
    const act = active ? s.guide.currentAct : c.currentAct;
    return `<button data-char="${esc(c.id)}" class="${active ? 'active' : ''}">${active ? '✓ ' : ''}${esc(active ? charName(s.character) : charName(c))}
      <div class="sub">${c.seenOnly ? 'Seen in log (not switched automatically)' : `${esc(c.className || '')} Lv ${level} · ${esc(actName(act))}`}</div></button>`;
  }).join('') + '<hr><button data-char="__new">+ New character</button><button data-char="__manage">Manage characters…</button>';
}

function ovGuideHtml(act: GuideAct | undefined, done: Set<string>): string {
  if (!act) return '<div class="empty">No guide data.</div>';
  const g = ovSnap.settings.guide;
  const steps = act.steps.filter((st) => g.showOptional || st.type !== 'optional');
  const currentIdx = steps.findIndex((st) => !done.has(st.id));
  if (currentIdx === -1) {
    const next = ovStatic.acts[g.currentAct + 1];
    return `<div class="empty">Act complete! ${next ? `Next: ${esc(next.actName)}. It switches over when you enter the first zone, or use › above.` : 'That was the last act. Good luck in the endgame!'}</div>`;
  }
  const start = g.showCompleted ? 0 : currentIdx;
  const limit = ovExpanded ? steps.length : currentIdx + Math.max(1, g.upcomingCount);
  const shown = steps.slice(start, Math.min(steps.length, limit));
  const here = ovSnap.settings.lastZone?.id;

  let html = '';
  let lastZone = '';
  for (const st of shown) {
    if (st.zone !== lastZone) {
      lastZone = st.zone;
      const isHere = here && st.zoneId.toLowerCase() === here;
      html += `<div class="zone-head${isHere ? ' here' : ''}">${isHere ? '📍 ' : ''}${esc(st.zone)}</div>`;
    }
    const type = ovStatic.stepTypes[st.type];
    const cls = ['step', done.has(st.id) ? 'done' : '', st === steps[currentIdx] ? 'current' : ''].join(' ');
    const sub = [g.showHints && st.hint, g.showHints && st.optionalNote, g.showHints && st.layoutTip].filter(Boolean).map((t) => esc(t)).join('<br>');
    html += `<div class="${cls}" data-action="step" data-arg="${esc(st.id)}">
      <span class="box"></span>
      <span class="dot" style="background:${esc(type?.color || '')}" title="${esc(type?.label || st.type)}"></span>
      <span class="text"><span class="desc">${esc(st.description)}</span>
        ${st.reward ? `<div class="reward">🎁 ${esc(st.reward)}</div>` : ''}
        ${sub ? `<div class="sub">${sub}</div>` : ''}</span>
    </div>`;
  }
  const remaining = steps.length - Math.min(steps.length, limit);
  if (remaining > 0 || ovExpanded) {
    html += `<button class="more" data-action="more">${ovExpanded ? 'Show fewer steps' : `Show ${remaining} more steps`}</button>`;
  }
  return html;
}

function ovNoBuild(what: string) {
  return `<div class="empty">No build imported yet.<br>Import a PoB code or a Maxroll / Mobalytics guide to see ${what} here.<br><button data-action="import">Import a build</button></div>`;
}

function ovGemsHtml(): string {
  const build = ovSnap.activeBuild;
  if (!build) return ovNoBuild('your gems');
  if (!build.skillSets.length) return '<div class="empty">This build has no gem setups.</div>';
  const pinned = ovSnap.settings.pinnedSkillSet;
  const idx = Math.min(pinned ?? ovSnap.auto.skillSet, build.skillSets.length - 1);
  const set = build.skillSets[idx];
  let html = `<div class="switcher">
    <button class="icon" data-action="setPrev">‹</button>
    <span class="title" title="${esc(set.title)}">${esc(set.title)}</span>
    <button class="icon" data-action="setNext">›</button>
    <button class="chip ${pinned === null ? 'on' : ''}" data-action="setAuto" title="Pick the set that fits your act and level">Auto</button>
  </div>`;
  for (const group of set.groups) {
    html += `<div class="group">${group.label ? `<div class="label">${esc(group.label)}</div>` : ''}`;
    group.gems.forEach((gem, i) => {
      const main = !gem.support && i === group.gems.findIndex((x) => !x.support);
      html += `<div class="gem ${gem.support ? 'support' : ''} ${main ? 'active' : ''}"><span>${gem.support ? '+ ' : ''}${esc(gem.name)}</span>${gem.level ? `<span class="lvl">${gem.level}</span>` : ''}</div>`;
    });
    html += '</div>';
  }
  return html;
}

function ovNotesHtml(): string {
  const build = ovSnap.activeBuild;
  if (!build) return ovNoBuild('the guide notes');
  if (!build.notes.length) return '<div class="empty">This build has no notes.</div>';
  ovNoteIndex = Math.min(ovNoteIndex, build.notes.length - 1);
  const note = build.notes[ovNoteIndex];
  return `<div class="switcher">
      <button class="icon" data-action="notePrev">‹</button>
      <span class="title">${esc(note.title)} <span class="muted">(${ovNoteIndex + 1}/${build.notes.length})</span></span>
      <button class="icon" data-action="noteNext">›</button>
    </div>
    <div class="notes">${renderNotes(note.content)}</div>`;
}

function ovRewardsHtml(): string {
  const checked = new Set(ovSnap.settings.questsChecked);
  const acts = ovStatic.quests.acts;
  const all = acts.flatMap((a) => a.steps);
  const sum = (re: RegExp, onlyChecked: boolean) => all
    .filter((st) => !onlyChecked || checked.has(st.id))
    .reduce((n, st) => n + (parseInt((re.exec(st.text) || [])[1] || '0', 10)), 0);
  const passives = /\+(\d+) passive skill points/i;
  const spirit = /\+(\d+) spirit/i;
  const res = /\+(\d+)% \w+ resistance/i;

  let html = `<div class="totals">
    <div><b>${sum(passives, true)}/${sum(passives, false)}</b>Passives</div>
    <div><b>${sum(spirit, true)}/${sum(spirit, false)}</b>Spirit</div>
    <div><b>${sum(res, true)}/${sum(res, false)}%</b>Resists</div>
  </div>
  <button class="more" data-action="allRewards">${ovShowAllRewards ? 'Only show the current act' : 'Show all acts'}</button>`;

  const current = ovSnap.settings.guide.currentAct;
  acts.forEach((a, i) => {
    if (!ovShowAllRewards && i !== current) return;
    html += `<div class="zone-head here">${esc(a.title)}</div><div class="qsum">${esc(a.summary)}</div>`;
    for (const st of a.steps) {
      html += `<div class="step ${checked.has(st.id) ? 'done' : ''}" data-action="quest" data-arg="${esc(st.id)}">
        <span class="box"></span><span class="text"><span class="desc">${esc(st.text)}</span>
        ${(st.notes || []).map((n) => `<div class="sub">• ${esc(n)}</div>`).join('')}</span></div>`;
    }
  });
  return html;
}

/** Bottom-right grip: drag to resize (transparent windows can't use the normal Windows border). */
function ovSetupGrip() {
  const grip = $('#grip');
  let startX = 0, startY = 0, startW = 0, startH = 0, active = false;
  grip.addEventListener('pointerdown', (e) => {
    active = true; startX = e.screenX; startY = e.screenY;
    startW = window.innerWidth; startH = window.innerHeight;
    grip.setPointerCapture(e.pointerId);
  });
  grip.addEventListener('pointermove', (e) => {
    if (!active) return;
    api.invoke('window:setOverlaySize', startW + (e.screenX - startX), startH + (e.screenY - startY));
  });
  const stop = () => { active = false; };
  grip.addEventListener('pointerup', stop);
  grip.addEventListener('pointercancel', stop);
}

ovInit();
