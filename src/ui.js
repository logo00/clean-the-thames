// HUD, toasts, the find card and the finds cabinet.
import { FINDS, TIERS, CURIOS } from './items.js';
import { findThumbnail } from './thumbs.js';
import { BAG_CAPACITY } from './loot.js';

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
  function showNextCard() {
    const card = cardQueue[0];
    if (!card) { els.card.classList.add('hidden'); notify(); return; }
    const { kind, def, mode } = card;
    const rec = kind === 'find' ? progress?.found[def.id] : progress?.spotted?.[def.id];
    const tier = kind === 'find' ? TIERS[def.tier] : CURIO_TIER;
    els.cardTier.textContent = kind === 'find' && def.complete ? `${tier.label} · complete!` : tier.label;
    els.cardTier.style.background = tier.color;
    els.cardImg.src = findThumbnail(def);
    els.cardName.textContent = def.name;
    const seen = rec ? `${kind === 'find' ? 'found' : 'spotted'} ${rec.count === 1 ? 'once' : `${rec.count} times`}, first on ${fmtDate(rec.first)}` : '';
    els.cardEra.textContent = kind === 'find'
      ? (mode === 'view' && seen ? `${def.era} · ${seen}` : def.era)
      : (mode === 'view' && seen ? seen : 'A curiosity, not for the bag');
    if (kind === 'find') {
      // everyday and modern finds aren't historically significant: no need to report them
      const keep = def.tier === 'everyday' || def.tier === 'modern';
      els.cardText.textContent = def.text + (keep ? ' Not of historical significance, so there is no need to report it: it’s yours to keep.' : '');
      els.cardClose.textContent = mode === 'view' ? 'Close' : mode === 'new' ? 'Add to cabinet' : 'Another one! Close';
    } else {
      els.cardText.textContent = `${def.text} ${def.why}`;
      els.cardClose.textContent = mode === 'view' ? 'Close' : 'Leave it be';
    }
    els.card.classList.remove('hidden');
    notify();
    els.cardClose.focus();
  }
  function queueCard(card) {
    cardQueue.push(card);
    if (cardQueue.length === 1) showNextCard();
  }
  function showFind(find) {
    const isNew = (progress?.found[find.id]?.count ?? 0) <= 1;
    queueCard({ kind: 'find', def: find, mode: isNew ? 'new' : 'again' });
  }
  function showCurio(curio, isNew) { queueCard({ kind: 'curio', def: curio, mode: isNew ? 'new' : 'again' }); }
  els.cardClose.addEventListener('click', () => { cardQueue.shift(); showNextCard(); });

  function cabTile(def, rec, onOpen) {
    const b = document.createElement('button');
    b.type = 'button';
    if (rec) {
      b.className = 'cab-item';
      b.innerHTML = `<img alt="" src="${findThumbnail(def)}"><div>${def.name}</div><div class="n">× ${rec.count}</div>`;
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
  function renderCabinet() {
    els.cabBody.innerHTML = '';
    for (const [tierId, tier] of Object.entries(TIERS)) {
      cabSection(tier.label, tier.color, FINDS.filter((f) => f.tier === tierId), (f) => progress.found[f.id], 'find');
    }
    cabSection('Spotted on the foreshore', CURIO_TIER.color, CURIOS, (c) => progress.spotted?.[c.id], 'curio');
    els.cabDetail.textContent = 'Tap anything you’ve found to learn more about it. The more litter you clear, the rarer the finds become.';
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
      if (!els.card.classList.contains('hidden')) { cardQueue.shift(); showNextCard(); }
      else closeCabinet();
    }
  });

  return {
    toast,
    setStats,
    showFind,
    showCurio,
    get modalOpen() { return anyOpen(); },
    setPickupEnabled(on) { els.pickup.disabled = !on; },
    onPickupButton(fn) { els.pickup.addEventListener('click', fn); },
  };
}
