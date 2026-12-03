import { services, whyPoints } from './content.js';
import {
  CHAPTERS,
  PANEL_WINDOWS,
  PLANET_COUNT,
  TOUR_START,
  STEP,
  planetArrive,
  planetLeave,
  window01,
  clamp01,
  U_TOTAL,
} from './timeline.js';

const ARROW = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 6l-6 6 6 6" /></svg>';
const pad = (n) => String(n).padStart(2, '0');

export function createHUD() {
  // ---------- generate planet panels ----------
  const host = document.getElementById('planet-panels');
  host.innerHTML = services
    .map(
      (s, i) => `
    <section class="panel panel--planet" data-panel="planet-${i}" id="planet-${i}" style="--tint:${s.tint}">
      <div class="card">
        <p class="eyebrow r"><span class="idx idx--ar">الكوكب <b>${pad(i + 1)}</b></span><span>${s.planet}</span><span class="en">${s.planetEn}</span></p>
        <h3 class="r">${s.title}</h3>
        <p class="lead r">${s.desc}</p>
        <div class="actions r">
          <a class="btn btn--primary" href="/services/${s.slug}">${s.cta} ${ARROW}</a>
        </div>
        <div class="pcount r"><b>${pad(i + 1)}</b><span>/ 08</span></div>
      </div>
    </section>`,
    )
    .join('');

  document.getElementById('why-points').innerHTML = whyPoints
    .map((p, i) => `<li class="point r"><span class="point__num">${pad(i + 1)}</span><h4>${p.title}</h4><p>${p.text}</p></li>`)
    .join('');

  // ---------- rail ----------
  const rail = document.getElementById('rail');
  rail.innerHTML = CHAPTERS.map(
    (c) => `<button type="button" data-jump="${c.id}"><span class="lbl">${c.label}</span><span class="bar"></span><span class="num">${c.num}</span></button>`,
  ).join('');
  const railBtns = [...rail.querySelectorAll('button')];

  // ---------- planet navigator + labels ----------
  const pnav = document.getElementById('pnav');
  pnav.innerHTML =
    `<span class="pnav__name" id="pnav-name"></span><div class="pnav__dots">` +
    services
      .map((s, i) => `<button type="button" data-jump="planet-${i}" style="--c:${s.tint}" aria-label="${s.planet} — ${s.title}"><i></i></button>`)
      .join('') +
    `</div>`;
  const pnavBtns = [...pnav.querySelectorAll('button')];
  const pnavName = document.getElementById('pnav-name');

  const plabels = document.getElementById('plabels');
  plabels.innerHTML = services.map((s, i) => `<span class="plabel"><b>${pad(i + 1)}</b>${s.planet}</span>`).join('');
  const labelEls = [...plabels.children];

  // ---------- panels ----------
  const panels = [...document.querySelectorAll('[data-panel]')].map((el) => ({
    el,
    win: PANEL_WINDOWS[el.dataset.panel],
    kids: [...el.querySelectorAll('.r')],
    v: -1,
  }));

  const readoutDeck = document.getElementById('readout-deck');
  const readoutFill = document.getElementById('readout-fill');
  const readoutPct = document.getElementById('readout-pct');
  const hint = document.getElementById('hint');
  const loader = document.getElementById('loader');
  const loaderBar = document.getElementById('loader-bar');

  let jumpHandler = () => {};
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-jump]');
    if (!a) return;
    e.preventDefault();
    jumpHandler(a.dataset.jump);
  });

  let lastChapter = -1;
  let lastPlanet = -2;

  return {
    setLoad(p) {
      loaderBar.style.width = `${Math.round(p * 100)}%`;
    },
    hideLoader() {
      loader.classList.add('is-done');
      document.documentElement.classList.add('is-ready');
    },
    onJump(fn) {
      jumpHandler = fn;
    },

    update(u, world) {
      // text panels
      for (const p of panels) {
        const v = window01(u, p.win);
        const [a, b, c] = p.win;
        const entering = u < c;
        const pin = b > a ? clamp01((u - a) / (b - a)) : 1;
        if (Math.abs(v - p.v) < 1e-4 && (pin >= 1 || v === 0)) continue;
        p.v = v;
        const on = v > 0.001;
        p.el.classList.toggle('is-on', on);
        p.el.classList.toggle('is-live', v > 0.6);
        if (!on) continue;
        p.el.style.opacity = v.toFixed(3);
        p.el.style.setProperty('--ty', `${((1 - v) * (entering ? 34 : -34)).toFixed(1)}px`);
        p.kids.forEach((k, i) => {
          const rv = entering ? clamp01(pin * 1.7 - i * 0.12) : 1;
          k.style.setProperty('--rv', rv.toFixed(3));
        });
      }

      // chapter rail + readout
      let ch = 0;
      for (let i = 0; i < CHAPTERS.length; i++) if (u >= CHAPTERS[i].from - 0.01) ch = i;
      if (ch !== lastChapter) {
        lastChapter = ch;
        railBtns.forEach((b, i) => b.classList.toggle('is-active', i === ch));
        readoutDeck.textContent = CHAPTERS[ch].deck;
      }
      const prog = clamp01(u / U_TOTAL);
      readoutFill.style.transform = `scaleX(${prog.toFixed(4)})`;
      readoutPct.textContent = String(Math.round(prog * 100)).padStart(3, '0');
      hint.style.opacity = (1 - clamp01(u / 0.3)).toFixed(3);

      // planet navigator
      const navV = window01(u, [planetArrive(0) - 0.6, planetArrive(0) - 0.2, planetLeave(PLANET_COUNT - 1), planetLeave(PLANET_COUNT - 1) + 0.3]);
      pnav.style.opacity = navV.toFixed(3);
      pnav.classList.toggle('is-live', navV > 0.5);
      const pi = Math.max(0, Math.min(PLANET_COUNT - 1, Math.floor((u - TOUR_START) / STEP)));
      if (pi !== lastPlanet) {
        lastPlanet = pi;
        pnavBtns.forEach((b, i) => b.classList.toggle('is-active', i === pi));
        pnavName.textContent = `${services[pi].planet} · ${services[pi].title}`;
      }

      // overview labels
      const lv = window01(u, [4.4, 4.75, 5.3, 5.65]);
      world.labels.forEach((l, i) => {
        const el = labelEls[i];
        if (!l.vis || lv <= 0.001) {
          el.style.opacity = '0';
          return;
        }
        el.style.opacity = lv.toFixed(3);
        el.style.transform = `translate3d(${l.x.toFixed(1)}px, ${l.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      });
    },
  };
}
