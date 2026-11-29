// HUD, toasts, the find card and the finds cabinet.
import { FINDS, TIERS, CURIOS } from './items.js';
import { findThumbnail } from './thumbs.js';
import { BAG_CAPACITY, CONDITIONS, MUST_REPORT, PERMITS } from './loot.js';
import { ACHIEVEMENTS } from './goals.js';
import { RIVER } from './river.js';
import { TRASH_BY_ID } from './items.js';

const $ = (id) => document.getElementById(id);

export function createUI({ onModalChange } = {}) {
  const els = {
    bagFill: $('bag-fill'), bagText: $('bag-text'), total: $('trash-total'), finds: $('finds-count'),
    toasts: $('toasts'), pickup: $('btn-pickup'), cabBtn: $('btn-cabinet'),
    card: $('find-card'), cardTier: $('fc-tier'), cardImg: $('fc-img'), cardName: $('fc-name'),
    cardEra: $('fc-era'), cardText: $('fc-text'), cardClose: $('fc-close'),
    cab: $('cabinet'), cabBody: $('cab-body'), cabClose: $('cab-close'), cabDetail: $('cab-detail'),
  };
  let progress = null;
  const cardQueue = [];

  const anyOpen = () => !els.card.classList.contains('hidden') || !els.cab.classList.contains('hidden');
  const notify = () => onModalChange?.(anyOpen());

  function toast(text, kind = '') {
    const t = document.createElement('div');
    t.className = `toast ${kind}`;
    t.textContent = text;
    els.toasts.appendChild(t);
    while (els.toasts.children.length > 3) els.toasts.firstChild.remove();
    setTimeout(() => { t.classList.add('leaving'); setTimeout(() => t.remove(), 400); }, 2200);
  }

  function setStats(p, fill) {
    progress = p;
    els.bagFill.style.width = `${Math.min(100, (fill / BAG_CAPACITY) * 100)}%`;
    els.bagFill.classList.toggle('nearly', fill >= BAG_CAPACITY * 0.75 && fill < BAG_CAPACITY);
    els.bagFill.classList.toggle('full', fill >= BAG_CAPACITY);
    els.bagText.textContent = `${fill} / ${BAG_CAPACITY}`;
    els.total.textContent = p.totalTrash;
    els.finds.textContent = Object.keys(p.found).length;
  }

  const CURIO_TIER = { label: 'Spotted · left where it lies', color: '#8fd0ff' };
  const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

  /**
   * Cards: { kind: 'find' | 'curio', def, mode: 'new' | 'again' | 'view' }.
   * 'view' is a card opened from the cabinet to read about something you already have.
   */
  /**
   * Cards in the queue:
   *   { kind: 'find' | 'curio', def, mode: 'new' | 'again' | 'view', condition?, mustReport?, onReport? }
   *   { kind: 'info', tag, color, title, sub, text, button }   (permit awards and the like)
   */
  function showNextCard() {
    const card = cardQueue[0];
    if (!card) { els.card.classList.add('hidden'); notify(); return; }
    els.card.classList.remove('hidden');
    notify();
    if (card.kind === 'info') {
      els.cardTier.textContent = card.tag;
      els.cardTier.style.background = card.color;
      els.cardImg.style.display = 'none';
      els.cardName.textContent = card.title;
      els.cardEra.textContent = card.sub || '';
      els.cardText.textContent = card.text;
      els.cardClose.textContent = card.button || 'OK';
      els.cardClose.focus();
      return;
    }
    els.cardImg.style.display = '';
    const { kind, def, mode } = card;
    const rec = kind === 'find' ? progress?.found[def.id] : progress?.spotted?.[def.id];
    const tier = kind === 'find' ? TIERS[def.tier] : CURIO_TIER;
    els.cardTier.textContent = kind === 'find' && def.complete ? `${tier.label} · complete!` : tier.label;
    els.cardTier.style.background = tier.color;
    els.cardImg.src = findThumbnail(def);
    els.cardName.textContent = def.name;
    const seen = rec ? `${kind === 'find' ? 'found' : 'spotted'} ${rec.count === 1 ? 'once' : `${rec.count} times`}, first on ${fmtDate(rec.first)}` : '';
    if (kind === 'find') {
      const cond = mode === 'view' ? (rec?.best != null ? `best: ${CONDITIONS[rec.best]}` : '') : (card.condition != null ? `condition: ${CONDITIONS[card.condition]}` : '');
      els.cardEra.textContent = [def.era, cond, mode === 'view' ? seen : ''].filter(Boolean).join(' · ');
      const keep = def.tier === 'everyday' || def.tier === 'modern';
      let extra = keep ? ' Not of historical significance, so there is no need to report it: it’s yours to keep.' : '';
      if (MUST_REPORT.has(def.tier)) {
        extra = mode === 'view'
          ? (rec?.reported ? ' Recorded with the Finds Liaison Officer.' : '')
          : ' It’s over 300 years old, so it should be reported to the Finds Liaison Officer at the Museum of London, who records finds like this for the Portable Antiquities Scheme.';
      }
      els.cardText.textContent = def.text + extra;
      els.cardClose.textContent = mode === 'view' ? 'Close'
        : card.mustReport ? 'Report it to the Finds Liaison Officer'
        : mode === 'new' ? 'Add to cabinet' : 'Another one! Close';
    } else {
      els.cardEra.textContent = mode === 'view' && seen ? seen : 'A curiosity, not for the bag';
      els.cardText.textContent = `${def.text} ${def.why}`;
      els.cardClose.textContent = mode === 'view' ? 'Close' : 'Leave it be';
    }
    els.cardClose.focus();
  }
  function queueCard(card) {
    cardQueue.push(card);
    if (cardQueue.length === 1) showNextCard();
  }
  /** opts: { condition, onReport } — onReport is called when the player reports an old find */
  function showFind(find, opts = {}) {
    const isNew = (progress?.found[find.id]?.count ?? 0) <= 1;
    queueCard({ kind: 'find', def: find, mode: isNew ? 'new' : 'again', condition: opts.condition, mustReport: MUST_REPORT.has(find.tier), onReport: opts.onReport });
  }
  function showCurio(curio, isNew) { queueCard({ kind: 'curio', def: curio, mode: isNew ? 'new' : 'again' }); }
  function showInfo(info) { queueCard({ kind: 'info', ...info }); }
  els.cardClose.addEventListener('click', () => {
    const card = cardQueue.shift();
    els.card.classList.remove('glow-2', 'glow-3', 'glow-4');
    if (card?.mustReport && card.mode !== 'view') card.onReport?.();
    showNextCard();
  });

  function cabTile(def, rec, onOpen) {
    const b = document.createElement('button');
    b.type = 'button';
    if (rec) {
      b.className = 'cab-item';
      const cond = rec.best != null ? ` · ${CONDITIONS[rec.best]}` : '';
      const badge = rec.reported ? '<span class="recorded" title="Recorded by the Finds Liaison Officer">recorded</span>' : '';
      b.innerHTML = `<img alt="" src="${findThumbnail(def)}"><div>${def.name}</div><div class="n">× ${rec.count}${cond}</div>${badge}`;
      b.addEventListener('click', onOpen);
    } else {
      b.className = 'cab-item missing';
      b.disabled = true;
      b.innerHTML = '<div class="q">?</div><div>Not yet found</div>';
    }
    return b;
  }
  function cabSection(label, color, defs, recOf, kind) {
    const have = defs.filter((d) => recOf(d)).length;
    const sec = document.createElement('div');
    sec.className = 'cab-tier';
    sec.innerHTML = `<h3><span class="dot" style="background:${color}"></span>${label}<span class="count">${have} / ${defs.length}</span></h3>`;
    const grid = document.createElement('div');
    grid.className = 'cab-grid';
    for (const d of defs) grid.appendChild(cabTile(d, recOf(d), () => queueCard({ kind, def: d, mode: 'view' })));
    sec.appendChild(grid);
    els.cabBody.appendChild(sec);
  }
  let cabTab = 'finds';
  document.getElementById('cab-tabs').addEventListener('click', (e) => {
    const t = e.target.dataset?.tab;
    if (!t) return;
    cabTab = t;
    for (const b of document.querySelectorAll('#cab-tabs button')) b.classList.toggle('on', b.dataset.tab === t);
    renderCabinet();
  });
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function renderToday() {
    const d = progress.daily;
    els.cabBody.appendChild(el('div', 'cab-permit', 'Three new challenges every day. Each one completed earns 10 reputation.'));
    for (const c of d?.items || []) {
      const row = el('div', `goal-row${c.done ? ' done' : ''}`);
      row.appendChild(el('div', 'goal-text', `${c.done ? '✔ ' : ''}${c.text}`));
      const bar = el('div', 'bar goal-bar');
      const fill = el('div', 'goal-fill');
      fill.style.width = `${Math.round((c.have / c.n) * 100)}%`;
      bar.appendChild(fill);
      row.appendChild(bar);
      row.appendChild(el('div', 'goal-n', `${c.have} / ${c.n}`));
      els.cabBody.appendChild(row);
    }
    els.cabDetail.textContent = 'Challenges reset at midnight.';
  }
  function renderAchievements() {
    const got = progress.achievements || {};
    const n = ACHIEVEMENTS.filter((a) => got[a.id]).length;
    els.cabBody.appendChild(el('div', 'cab-permit', `${n} of ${ACHIEVEMENTS.length} achievements`));
    const grid = el('div', 'ach-grid');
    for (const a of ACHIEVEMENTS) {
      const card = el('div', `ach${got[a.id] ? ' got' : ''}`);
      card.appendChild(el('div', 'ach-name', `${got[a.id] ? '★ ' : ''}${a.name}`));
      card.appendChild(el('div', 'ach-text', a.text));
      if (got[a.id]) card.appendChild(el('div', 'ach-date', fmtDate(got[a.id])));
      grid.appendChild(card);
    }
    els.cabBody.appendChild(grid);
    els.cabDetail.textContent = '';
  }
  function renderStats() {
    const st = progress.stats || {};
    const km = ((st.distance || 0) / 1000).toFixed(1);
    const lines = [
      ['Litter cleared', st.cleared || 0], ['Bags emptied', st.bags || 0], ['Walked', `${km} km`],
      ['Finds', Object.values(st.eras || {}).reduce((t, x) => t + x, 0)], ['Scrapes / digs', `${st.scrapes || 0} / ${st.digs || 0}`],
      ['Tides turned', st.tides || 0], ['Access points visited', `${Object.keys(st.visited || {}).length} / ${RIVER.jumps.length}`],
      ['Bridges passed', `${Object.keys(st.bridges || {}).length} / ${RIVER.bridges.length}`], ['Reputation', progress.rep || 0],
    ];
    const tbl = el('div', 'stat-grid');
    for (const [k, v] of lines) { tbl.appendChild(el('div', 'stat-k', k)); tbl.appendChild(el('div', 'stat-v', String(v))); }
    els.cabBody.appendChild(tbl);
    // top litter types and stretches
    const top = (obj, fmt, n = 8) => Object.entries(obj || {}).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [fmt(k), v]);
    for (const [title, rows] of [
      ['Most collected', top(st.litter, (id) => TRASH_BY_ID[id]?.name || id)],
      ['Busiest stretches (nearest bridge)', top(st.byPlace, (k) => k)],
    ]) {
      els.cabBody.appendChild(el('h3', 'stat-h', title));
      const g = el('div', 'stat-grid');
      if (!rows.length) g.appendChild(el('div', 'stat-k', 'Nothing yet'));
      for (const [k, v] of rows) { g.appendChild(el('div', 'stat-k', k)); g.appendChild(el('div', 'stat-v', String(v))); }
      els.cabBody.appendChild(g);
    }
    els.cabDetail.textContent = '';
  }

  function renderCabinet() {
    els.cabBody.innerHTML = '';
    if (cabTab === 'today') return renderToday();
    if (cabTab === 'achievements') return renderAchievements();
    if (cabTab === 'stats') return renderStats();
    for (const [tierId, tier] of Object.entries(TIERS)) {
      cabSection(tier.label, tier.color, FINDS.filter((f) => f.tier === tierId), (f) => progress.found[f.id], 'find');
    }
    cabSection('Spotted on the foreshore', CURIO_TIER.color, CURIOS, (c) => progress.spotted?.[c.id], 'curio');
    els.cabDetail.textContent = 'Tap anything you’ve found to learn more about it. The more litter you clear, the rarer the finds become.';
    // permit and reputation at the top
    const p = progress.permit || 0;
    const next = PERMITS[p + 1];
    const head = document.createElement('div');
    head.className = 'cab-permit';
    const reported = Object.values(progress.found).reduce((t, r) => t + (r.reported || 0), 0);
    head.textContent = `${PERMITS[p].name} · reputation ${progress.rep || 0}${next ? ` (${next.name} at ${next.rep})` : ''} · ${reported} find${reported === 1 ? '' : 's'} recorded with the Finds Liaison Officer`;
    els.cabBody.prepend(head);
  }

  function openCabinet() {
    if (!progress) return;
    renderCabinet();
    els.cab.classList.remove('hidden');
    notify();
  }
  function closeCabinet() { els.cab.classList.add('hidden'); notify(); }
  els.cabBtn.addEventListener('click', () => (els.cab.classList.contains('hidden') ? openCabinet() : closeCabinet()));
  els.cabClose.addEventListener('click', closeCabinet);
  els.cab.addEventListener('click', (e) => { if (e.target === els.cab) closeCabinet(); });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyI') { els.cab.classList.contains('hidden') ? openCabinet() : closeCabinet(); }
    if (e.code === 'Escape') {
      if (!els.card.classList.contains('hidden')) els.cardClose.click();
      else closeCabinet();
    }
  });

  return {
    toast,
    setStats,
    showFind,
    showCurio,
    showInfo,
    get modalOpen() { return anyOpen(); },
    setPickupEnabled(on) { els.pickup.disabled = !on; },
    onPickupButton(fn) { els.pickup.addEventListener('click', fn); },
  };
}
