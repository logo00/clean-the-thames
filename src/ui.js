// HUD, toasts, the find card and the finds cabinet.
import { FINDS, TIERS, FIND_BY_ID } from './items.js';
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

  function showNextCard() {
    const find = cardQueue[0];
    if (!find) { els.card.classList.add('hidden'); notify(); return; }
    const tier = TIERS[find.tier];
    els.cardTier.textContent = find.complete ? `${tier.label} · complete!` : tier.label;
    els.cardTier.style.background = tier.color;
    els.cardImg.src = findThumbnail(find);
    els.cardName.textContent = find.name;
    els.cardEra.textContent = find.era;
    // everyday and modern finds aren't historically significant: no need to report them
    const keep = find.tier === 'everyday' || find.tier === 'modern';
    els.cardText.textContent = find.text + (keep ? ' Not of historical significance, so there is no need to report it: it’s yours to keep.' : '');
    const isNew = (progress?.found[find.id]?.count ?? 0) <= 1;
    els.cardClose.textContent = isNew ? 'Add to cabinet' : 'Another one! Close';
    els.card.classList.remove('hidden');
    notify();
    els.cardClose.focus();
  }
  function showFind(find) {
    cardQueue.push(find);
    if (cardQueue.length === 1) showNextCard();
  }
  els.cardClose.addEventListener('click', () => { cardQueue.shift(); showNextCard(); });

  function renderCabinet(selectedId) {
    els.cabBody.innerHTML = '';
    for (const [tierId, tier] of Object.entries(TIERS)) {
      const list = FINDS.filter((f) => f.tier === tierId);
      const have = list.filter((f) => progress.found[f.id]).length;
      const sec = document.createElement('div');
      sec.className = 'cab-tier';
      sec.innerHTML = `<h3><span class="dot" style="background:${tier.color}"></span>${tier.label}<span class="count">${have} / ${list.length}</span></h3>`;
      const grid = document.createElement('div');
      grid.className = 'cab-grid';
      for (const f of list) {
        const rec = progress.found[f.id];
        const b = document.createElement('button');
        b.type = 'button';
        if (rec) {
          b.className = 'cab-item';
          b.innerHTML = `<img alt="" src="${findThumbnail(f)}"><div>${f.name}</div><div class="n">× ${rec.count}</div>`;
          b.addEventListener('click', () => showDetail(f.id));
        } else {
          b.className = 'cab-item missing';
          b.disabled = true;
          b.innerHTML = '<div class="q">?</div><div>Not yet found</div>';
        }
        grid.appendChild(b);
      }
      sec.appendChild(grid);
      els.cabBody.appendChild(sec);
    }
    showDetail(selectedId);
  }
  function showDetail(id) {
    const f = id && FIND_BY_ID[id];
    if (!f || !progress.found[id]) {
      els.cabDetail.textContent = 'Pick up trash to uncover finds. The more you clear, the rarer the finds become.';
      return;
    }
    const first = new Date(progress.found[id].first).toLocaleDateString();
    els.cabDetail.innerHTML = '';
    const b = document.createElement('b');
    b.textContent = `${f.name} · ${f.era}`;
    const p = document.createElement('div');
    p.textContent = `${f.text} First found ${first}.`;
    els.cabDetail.append(b, p);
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
    get modalOpen() { return anyOpen(); },
    setPickupEnabled(on) { els.pickup.disabled = !on; },
    onPickupButton(fn) { els.pickup.addEventListener('click', fn); },
  };
}
