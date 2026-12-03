import '@fontsource/alexandria/500.css';
import '@fontsource/alexandria/700.css';
import '@fontsource/alexandria/800.css';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/500.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './styles.css';
import Lenis from 'lenis';
import { U_TOTAL, jumpTarget } from './timeline.js';
import { createHUD } from './hud.js';
import { createWorld } from './scene/world.js';

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

async function boot() {
  document.documentElement.style.setProperty('--u-total', U_TOTAL);
  const hud = createHUD();

  const params = new URLSearchParams(location.search);
  const exportMode = params.has('bake-export');
  // ?raw shows the old real-time lighting (handy to compare with the bake)
  const lighting = exportMode || params.has('raw') ? 'realtime' : 'baked';

  let world;
  try {
    world = await createWorld(document.getElementById('webgl'), { onProgress: hud.setLoad, lighting });
  } catch (err) {
    console.error('[kawn] WebGL scene failed, showing static layout', err);
    document.documentElement.classList.add('no-webgl');
    hud.hideLoader();
    return;
  }

  const lenis = new Lenis({
    lerp: reduceMotion ? 1 : 0.08,
    smoothWheel: !reduceMotion,
    wheelMultiplier: 0.85,
    touchMultiplier: 1.4,
  });

  const progressU = () => (lenis.limit > 0 ? (lenis.animatedScroll / lenis.limit) * U_TOTAL : 0);
  const scrollForU = (u) => (u / U_TOTAL) * lenis.limit;

  hud.onJump((key) => {
    const u = jumpTarget(key);
    const dist = Math.abs(u - progressU());
    lenis.scrollTo(scrollForU(u), {
      duration: reduceMotion ? 0 : Math.min(4.2, 1.2 + dist * 0.35),
      easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    });
  });

  let uSmooth = progressU();
  let last = performance.now();

  // debug / review helper: window.kawn.go(u) jumps straight to a point of the journey
  window.kawn = {
    go(u) {
      lenis.scrollTo(scrollForU(u), { immediate: true, force: true });
      uSmooth = u;
    },
    get u() {
      return uSmooth;
    },
    U_TOTAL,
  };

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    lenis.raf(now);
    const target = progressU();
    uSmooth += (target - uSmooth) * (1 - Math.exp(-dt * (reduceMotion ? 30 : 5.5)));
    if (Math.abs(target - uSmooth) < 1e-4) uSmooth = target;
    world.update(uSmooth, now / 1000, dt);
    hud.update(uSmooth, world);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  hud.hideLoader();

  if (exportMode) {
    const { exportForBake } = await import('./bake/export.js');
    const info = await exportForBake(world.bakeRooms);
    console.log('[kawn] bake export saved to bake/in/ship-export.glb', info);
    window.kawnBakeExport = info;
  }
}

boot();
