// HUD, toasts, the find card and the finds cabinet.
import { FINDS, TIERS, CURIOS } from './items.js';
import { findThumbnail } from './thumbs.js';
import { BAG_CAPACITY, CONDITIONS, MUST_REPORT, PERMITS } from './loot.js';
import { ACHIEVEMENTS } from './goals.js';
import { RIVER } from './river.js';
import { TRASH_BY_ID, FIND_BY_ID } from './items.js';
import { SETS, idCard } from './sets.js';
import { BIRDS } from './birds.js';

const $ = (id) => document.getElementById(id);

export function createUI({ onModalChange, onWash, onChange } = {}) {
  const els = {
    bagFill: $('bag-fill'), bagText: $('bag-text'), total: $('trash-total'), finds: $('finds-count'),
    toasts: $('toasts'), pickup: $('btn-pickup'), cabBtn: $('btn-cabinet'),
    card: $('find-card'), cardTier: $('fc-tier'), cardImg: $('fc-img'), cardName: $('fc-name'),
    cardEra: $('fc-era'), cardText: $('fc-text'), cardClose: $('fc-close'), cardWash: $('fc-wash'), cardId: $('fc-id'),
    cab: $('cabinet'), cabBody: $('cab-body'), cabClose: $('cab-close'), cabDetail: $('cab-detail'),
  };
  let progress = null;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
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
  const BIRD_TIER = { label: 'Birdwatching', color: '#c8a0ff' };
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
    els.cardWash.hidden = true;
    els.cardId.classList.add('hidden');
    els.cardImg.classList.remove('muddy');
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
    const rec = kind === 'find' ? progress?.found[def.id] : kind === 'bird' ? progress?.birds?.[def.id] : progress?.spotted?.[def.id];
    const tier = kind === 'find' ? TIERS[def.tier] : kind === 'bird' ? BIRD_TIER : CURIO_TIER;
    els.cardTier.textContent = kind === 'find' && def.complete ? `${tier.label} · complete!` : tier.label;
    els.cardTier.style.background = tier.color;
    els.cardImg.src = findThumbnail(def);
    els.cardName.textContent = def.name;
    const seen = rec ? `${kind === 'find' ? 'found' : kind === 'bird' ? 'seen' : 'spotted'} ${rec.count === 1 ? 'once' : `${rec.count} times`}, first on ${fmtDate(rec.first)}` : '';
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
      // straight out of the mud it's muddy; wash it at home (from the cabinet) for the full ID card
      if (rec && !rec.washed) {
        els.cardImg.classList.add('muddy');
        if (mode === 'view') els.cardWash.hidden = false;
        else els.cardText.textContent += ' It’s caked in mud: wash it at home (open it in your Finds cabinet) to see its full ID card.';
      } else if (rec?.washed) showId(def, rec);
      els.cardClose.textContent = mode === 'view' ? 'Close'
        : card.mustReport ? 'Report it to the Finds Liaison Officer'
        : mode === 'new' ? 'Add to cabinet' : 'Another one! Close';
    } else if (kind === 'bird') {
      els.cardEra.textContent = [def.latin, mode === 'view' ? seen : (mode === 'new' ? 'a new bird for your list!' : '')].filter(Boolean).join(' · ');
      els.cardText.textContent = def.text;
      els.cardClose.textContent = mode === 'view' ? 'Close' : 'Lovely';
    } else {
      els.cardEra.textContent = mode === 'view' && seen ? seen : 'A curiosity, not for the bag';
      els.cardText.textContent = `${def.text} ${def.why}`;
      els.cardClose.textContent = mode === 'view' ? 'Close' : 'Leave it be';
    }
    els.cardClose.focus();
  }
  function showId(def, rec) {
    const { rows, tip } = idCard(def, rec);
    els.cardId.innerHTML = '';
    for (const [k, v] of rows) { els.cardId.appendChild(el('div', 'k', k)); els.cardId.appendChild(el('div', 'v', v)); }
    els.cardId.appendChild(el('div', 'tip', tip));
    els.cardId.classList.remove('hidden');
  }
  els.cardWash.addEventListener('click', () => {
    const card = cardQueue[0];
    const rec = card && progress?.found[card.def.id];
    if (!rec || rec.washed) return;
    rec.washed = Date.now();
    els.cardImg.classList.remove('muddy');
    els.cardWash.hidden = true;
    onWash?.(card.def);
    setTimeout(() => showId(card.def, rec), 700);
    if (!els.cab.classList.contains('hidden')) renderCabinet();
  });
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
  function showBird(bird, isNew) { queueCard({ kind: 'bird', def: bird, mode: isNew ? 'new' : 'again' }); }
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
      b.className = rec.washed ? 'cab-item' : 'cab-item muddy';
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

  // ---------------------------------------------------------------- display shelves
  const SLOTS = 15;
  let picking = -1;
  function renderShelves() {
    progress.shelves ??= Array(SLOTS).fill(null);
    els.cabBody.appendChild(el('div', 'cab-permit', 'Arrange your favourite finds on the shelves. Tap a space to choose what goes there. Only washed finds can go on display.'));
    for (let r = 0; r < 3; r++) {
      const shelf = el('div', 'shelf');
      for (let c = 0; c < 5; c++) {
        const i = r * 5 + c;
        const id = progress.shelves[i];
        const b = el('button', `slot${id ? ' filled' : ''}`);
        b.type = 'button';
        if (id && FIND_BY_ID[id]) {
          const img = new Image();
          img.src = findThumbnail(FIND_BY_ID[id]);
          img.alt = '';
          b.appendChild(img);
          b.appendChild(el('div', null, FIND_BY_ID[id].name));
        } else b.appendChild(el('div', 'plus', '+'));
        b.addEventListener('click', () => { picking = picking === i ? -1 : i; renderCabinet(); });
        shelf.appendChild(b);
      }
      els.cabBody.appendChild(shelf);
    }
    if (picking >= 0) {
      const box = el('div', 'picker');
      const washed = FINDS.filter((f) => progress.found[f.id]?.washed);
      box.appendChild(el('div', 'cab-permit', washed.length ? 'Choose a find for this space:' : 'Nothing washed yet: open a find from the Finds tab and wash it first.'));
      const grid = el('div', 'cab-grid');
      for (const f of washed) grid.appendChild(cabTile(f, progress.found[f.id], () => { progress.shelves[picking] = f.id; picking = -1; onChange?.(); renderCabinet(); }));
      box.appendChild(grid);
      if (progress.shelves[picking]) {
        const clear = el('button', 'ui-btn small', 'Empty this space');
        clear.type = 'button';
        clear.addEventListener('click', () => { progress.shelves[picking] = null; picking = -1; onChange?.(); renderCabinet(); });
        box.appendChild(clear);
      }
      els.cabBody.appendChild(box);
    }
    const save = el('button', 'ui-btn wide', 'Save a picture of my shelves');
    save.type = 'button';
    save.style.marginTop = '12px';
    save.addEventListener('click', () => sharePicture());
    els.cabBody.appendChild(save);
    els.cabDetail.textContent = '';
  }

  /** Draw the shelves as a picture and save it (or share it, on phones that can). */
  async function sharePicture() {
    const W = 1200, H = 900;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d');
    const bg = x.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#2a2420');
    bg.addColorStop(1, '#14100e');
    x.fillStyle = bg;
    x.fillRect(0, 0, W, H);
    x.fillStyle = '#f1ece2';
    x.font = 'bold 44px Georgia, serif';
    x.textAlign = 'center';
    x.fillText('My finds from the Thames foreshore', W / 2, 70);
    x.font = '22px Georgia, serif';
    x.fillStyle = '#c9b88a';
    x.fillText(`Clean the Thames · ${progress.totalTrash} pieces of litter cleared · ${Object.keys(progress.found).length} kinds of find`, W / 2, 108);
    const load = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
    for (let r = 0; r < 3; r++) {
      const y = 150 + r * 240;
      for (let col = 0; col < 5; col++) {
        const id = progress.shelves?.[r * 5 + col];
        if (!id || !FIND_BY_ID[id]) continue;
        const img = await load(findThumbnail(FIND_BY_ID[id]));
        const cx = 120 + col * 240;
        if (img) x.drawImage(img, cx - 80, y + 10, 160, 160);
        x.fillStyle = '#e8dcc0';
        x.font = '17px Georgia, serif';
        x.fillText(FIND_BY_ID[id].name, cx, y + 196, 220);
      }
      x.fillStyle = '#6a4a2a';
      x.fillRect(40, y + 172, W - 80, 14);
      x.fillStyle = '#4a321c';
      x.fillRect(40, y + 186, W - 80, 6);
    }
    const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
    const file = new File([blob], 'my-thames-finds.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'My Thames finds' }); return; } catch { /* fall back to a download */ }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'my-thames-finds.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('Saved my-thames-finds.png', 'good');
  }

  // ---------------------------------------------------------------- collection sets
  function renderSets() {
    const done = SETS.filter((st) => progress.sets?.[st.id]).length;
    els.cabBody.appendChild(el('div', 'cab-permit', `${done} of ${SETS.length} sets complete. Finish a set for bonus reputation.`));
    for (const st of SETS) {
      const have = st.finds.filter((id) => progress.found[id]).length;
      const card = el('div', `set-card${progress.sets?.[st.id] ? ' done' : ''}`);
      card.appendChild(el('h4', null, `${progress.sets?.[st.id] ? '★ ' : ''}${st.name} · ${have} / ${st.finds.length} · +${st.reward} reputation`));
      card.appendChild(el('p', null, st.text));
      const th = el('div', 'set-thumbs');
      for (const id of st.finds) {
        if (progress.found[id]) {
          const img = new Image();
          img.src = findThumbnail(FIND_BY_ID[id]);
          img.alt = FIND_BY_ID[id].name;
          img.title = FIND_BY_ID[id].name;
          th.appendChild(img);
        } else th.appendChild(el('span', 'q', '?'));
      }
      card.appendChild(th);
      els.cabBody.appendChild(card);
    }
    els.cabDetail.textContent = '';
  }

  function renderCabinet() {
    els.cabBody.innerHTML = '';
    if (cabTab === 'today') return renderToday();
    if (cabTab === 'achievements') return renderAchievements();
    if (cabTab === 'stats') return renderStats();
    if (cabTab === 'shelves') return renderShelves();
    if (cabTab === 'sets') return renderSets();
    for (const [tierId, tier] of Object.entries(TIERS)) {
      cabSection(tier.label, tier.color, FINDS.filter((f) => f.tier === tierId), (f) => progress.found[f.id], 'find');
    }
    cabSection('Spotted on the foreshore', CURIO_TIER.color, CURIOS, (c) => progress.spotted?.[c.id], 'curio');
    cabSection('Birds seen on the river', BIRD_TIER.color, BIRDS, (b) => progress.birds?.[b.id], 'bird');
    els.cabDetail.textContent = 'Tap anything you’ve found to learn more about it. The more litter you clear, the rarer the finds become.';
    // permit and reputation at the top
    const p = progress.permit || 0;
    const next = p >= 1 ? PERMITS[p + 1] : null;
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
    showBird,
    showInfo,
    get modalOpen() { return anyOpen(); },
    setPickupEnabled(on) { els.pickup.disabled = !on; },
    onPickupButton(fn) { els.pickup.addEventListener('click', fn); },
  };
}
