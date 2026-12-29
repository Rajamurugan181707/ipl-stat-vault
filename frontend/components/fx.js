// Vanta.js 3D WebGL Background + Lenis Smooth Scroll + Scroll Reveal Engine

let vantaInstance = null;
let lenisInstance = null;
let rafId = null;

const FX_MODES = ['net', 'fog', 'off'];
const FX_LABELS = {
  net: '3D Net',
  fog: '3D Aurora',
  off: 'Minimal',
};

function prefersReducedMotion() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function initVanta(mode) {
  const el = document.getElementById('vanta-bg');
  if (!el) return;

  // Destroy existing instance cleanly
  if (vantaInstance && typeof vantaInstance.destroy === 'function') {
    try {
      vantaInstance.destroy();
    } catch (_) {}
    vantaInstance = null;
  }

  if (mode === 'off' || !window.VANTA || !window.THREE) {
    el.style.opacity = '0';
    return;
  }

  el.style.opacity = '1';

  try {
    if (mode === 'fog' && window.VANTA.FOG) {
      vantaInstance = window.VANTA.FOG({
        el: '#vanta-bg',
        THREE: window.THREE,
        mouseControls: true,
        touchControls: true,
        gyroControls: false,
        minHeight: 200.0,
        minWidth: 200.0,
        highlightColor: 0xf6c042,
        midtoneColor: 0x5a189a,
        lowlightColor: 0x0b132b,
        baseColor: 0x06070a,
        blurFactor: 0.65,
        speed: 1.1,
        zoom: 0.85,
      });
    } else if (window.VANTA.NET) {
      vantaInstance = window.VANTA.NET({
        el: '#vanta-bg',
        THREE: window.THREE,
        mouseControls: true,
        touchControls: true,
        gyroControls: false,
        minHeight: 200.0,
        minWidth: 200.0,
        scale: 1.0,
        scaleMobile: 1.0,
        color: 0xf6c042,
        backgroundColor: 0x06070a,
        points: 8.5,
        maxDistance: 21.0,
        spacing: 18.0,
        showDots: true,
      });
    }
  } catch (err) {
    console.warn('Vanta.js initialization skipped (WebGL unavailable):', err);
    el.style.opacity = '0';
  }
}

export function initLenis() {
  const wrapper = document.querySelector('.main-content');
  const progressBar = document.getElementById('scroll-progress-bar');
  if (!wrapper) return;

  // Update scroll progress bar on native or Lenis scroll
  const updateProgress = () => {
    if (!progressBar) return;
    const maxScroll = wrapper.scrollHeight - wrapper.clientHeight;
    const pct = maxScroll > 0 ? Math.min(100, (wrapper.scrollTop / maxScroll) * 100) : 0;
    progressBar.style.width = `${pct.toFixed(1)}%`;
  };

  wrapper.addEventListener('scroll', updateProgress, { passive: true });

  if (prefersReducedMotion() || typeof window.Lenis === 'undefined') {
    return;
  }

  try {
    lenisInstance = new window.Lenis({
      wrapper: wrapper,
      content: wrapper,
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 0.95,
      touchMultiplier: 1.5,
    });

    lenisInstance.on('scroll', updateProgress);

    const raf = (time) => {
      if (lenisInstance) lenisInstance.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);
  } catch (err) {
    console.warn('Lenis smooth scroll init skipped:', err);
  }
}

export function resetScroll() {
  const wrapper = document.querySelector('.main-content');
  const progressBar = document.getElementById('scroll-progress-bar');
  if (lenisInstance) {
    lenisInstance.scrollTo(0, { immediate: true });
  } else if (wrapper) {
    wrapper.scrollTop = 0;
  }
  if (progressBar) progressBar.style.width = '0%';
}

export function observeReveals(rootEl) {
  if (!rootEl) return;
  const targets = rootEl.querySelectorAll('.glassmorphic, .stat-card, .chart-card');
  if (!targets.length) return;

  if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
    targets.forEach((el) => el.classList.add('is-revealed'));
    return;
  }

  const wrapper = document.querySelector('.main-content');
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed');
          observer.unobserve(entry.target);
        }
      });
    },
    { root: wrapper || null, threshold: 0.04, rootMargin: '0px 0px -12px 0px' }
  );

  targets.forEach((el, idx) => {
    el.classList.add('reveal-on-scroll');
    el.style.transitionDelay = `${Math.min(idx * 45, 220)}ms`;
    observer.observe(el);
  });
}

export function initFX() {
  // Determine initial Vanta mode
  const saved = localStorage.getItem('ipl_vault_fx_mode');
  let currentMode = prefersReducedMotion() ? 'off' : (FX_MODES.includes(saved) ? saved : 'net');

  initVanta(currentMode);
  initLenis();

  // Wire FX mode toggle button in top header
  const toggleBtn = document.getElementById('fx-toggle-btn');
  const toggleLabel = document.getElementById('fx-toggle-label');
  const updateToggleUI = () => {
    if (toggleLabel) toggleLabel.textContent = FX_LABELS[currentMode] || '3D Net';
    if (toggleBtn) toggleBtn.setAttribute('aria-label', `Background effect: ${FX_LABELS[currentMode]}. Click to switch.`);
  };
  updateToggleUI();

  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      const nextIdx = (FX_MODES.indexOf(currentMode) + 1) % FX_MODES.length;
      currentMode = FX_MODES[nextIdx];
      localStorage.setItem('ipl_vault_fx_mode', currentMode);
      initVanta(currentMode);
      updateToggleUI();
    });
  }
}
