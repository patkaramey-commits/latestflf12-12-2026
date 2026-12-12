import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { CinematicStage } from './engine/CinematicStage';

gsap.registerPlugin(ScrollTrigger);

function hasWebGLSupport(): boolean {
  try {
    const test = document.createElement('canvas');
    return !!(
      window.WebGLRenderingContext &&
      (test.getContext('webgl2') || test.getContext('webgl') || test.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

async function init(): Promise<void> {
  const canvas = document.getElementById('webgl-canvas') as HTMLCanvasElement;
  const poster = document.getElementById('cinematic-poster') as HTMLElement;
  const posterBarFill = document.getElementById('poster-bar-fill') as HTMLElement;
  const fallback = document.getElementById('webgl-fallback') as HTMLElement;
  const quoteOpening = document.getElementById('quote-opening') as HTMLElement;
  const quoteFinale = document.getElementById('quote-finale') as HTMLElement;
  const quoteShadows = document.getElementById('quote-shadows') as HTMLElement | null;
  const zoetropeEditorial = document.getElementById('zoetrope-editorial') as HTMLElement | null;
  const zoetropeTopEyebrow = document.getElementById('zoetrope-top-eyebrow') as HTMLElement | null;
  const zoetropeHeadlineBlock = document.getElementById('zoetrope-headline-block') as HTMLElement | null;
  const zoetropeCaption = document.getElementById('zoetrope-caption') as HTMLElement | null;
  const quoteLantern = document.getElementById('quote-lantern') as HTMLElement | null;
  const lanternEditorial = document.getElementById('lantern-editorial') as HTMLElement | null;
  const lanternCaption = document.getElementById('lantern-caption') as HTMLElement | null;
  const quoteCinema = document.getElementById('quote-cinema') as HTMLElement | null;
  const cinemaEditorial = document.getElementById('cinema-editorial') as HTMLElement | null;
  const cinemaCaption = document.getElementById('cinema-caption') as HTMLElement | null;
  const studioEditorial = document.getElementById('studio-editorial') as HTMLElement | null;
  const studioEyebrow = document.getElementById('studio-eyebrow') as HTMLElement | null;
  const studioTitleBlock = document.getElementById('studio-title-block') as HTMLElement | null;
  const studioTagline = document.getElementById('studio-tagline') as HTMLElement | null;
  const filmVignette = document.getElementById('film-vignette') as HTMLElement | null;
  const scrollPrompt = document.getElementById('scroll-prompt') as HTMLElement;
  const progressFill = document.getElementById('film-progress-fill') as HTMLElement;
  const topChapterButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.chapter-link'));
  const timelineButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.timeline-chapter'));
  const playFilmBtn = document.getElementById('play-film-btn') as HTMLButtonElement | null;
  const playFilmLabel = document.getElementById('play-film-label') as HTMLElement | null;
  const playIcon = document.getElementById('play-icon') as SVGElement | null;
  const pauseIcon = document.getElementById('pause-icon') as SVGElement | null;
  const studioModal = document.getElementById('studio-modal') as HTMLElement | null;
  const studioKicker = document.getElementById('studio-modal-kicker') as HTMLElement | null;
  const studioTitle = document.getElementById('studio-modal-title') as HTMLElement | null;
  const studioDesc = document.getElementById('studio-modal-desc') as HTMLElement | null;
  const studioForm = document.getElementById('studio-form') as HTMLFormElement | null;
  const studioSuccess = document.getElementById('studio-success') as HTMLElement | null;
  const scrollTrack = document.getElementById('top') as HTMLElement;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isMobile =
    window.innerWidth <= 820 ||
    window.matchMedia('(pointer: coarse)').matches;

  if (!hasWebGLSupport()) {
    poster.classList.add('is-ready');
    fallback.hidden = false;
    return;
  }

  const stage = new CinematicStage(canvas, isMobile, reducedMotion);

  // Preload environment layers & initial anchor video frames behind poster
  await stage.loadAssets((ratio) => {
    posterBarFill.style.transform = `scaleX(${Math.max(0.08, ratio).toFixed(3)})`;
  });

  // Smooth scrolling via Lenis coupled to GSAP ScrollTrigger (scrub: 1.2)
  const lenis = new Lenis({
    duration: reducedMotion ? 0.1 : 1.25,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: !reducedMotion,
    touchMultiplier: 1.15,
  });

  lenis.on('scroll', ScrollTrigger.update);

  let targetProgress = 0;
  let smoothProgress = 0;
  let prevSmoothProgress = 0;
  let scrollDirection = 1;
  let lastFrameTime = performance.now();
  let isPlayingFilm = false;

  ScrollTrigger.create({
    trigger: scrollTrack,
    start: 'top top',
    end: 'bottom bottom',
    scrub: reducedMotion ? true : 1.2,
    onUpdate: (self) => {
      targetProgress = self.progress;
    },
  });

  let isAtEnd = false;
  const syncPlayLabel = () => {
    if (!playFilmLabel) return;
    if (isPlayingFilm) {
      playFilmLabel.textContent = 'Pause';
    } else if (isAtEnd) {
      playFilmLabel.innerHTML = 'Replay<span class="play-film-extra"> Film</span>';
    } else {
      playFilmLabel.innerHTML = 'Play<span class="play-film-extra"> Film</span>';
    }
  };

  const setPlayFilmState = (playing: boolean) => {
    isPlayingFilm = playing;
    if (playFilmBtn) playFilmBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    syncPlayLabel();
    if (playIcon) playIcon.toggleAttribute('hidden', playing);
    if (pauseIcon) pauseIcon.toggleAttribute('hidden', !playing);
  };

  // Stop auto-play immediately on manual wheel or touch input
  window.addEventListener('wheel', () => { if (isPlayingFilm) setPlayFilmState(false); }, { passive: true });
  window.addEventListener('touchstart', () => { if (isPlayingFilm) setPlayFilmState(false); }, { passive: true });

  playFilmBtn?.addEventListener('click', () => {
    if (isPlayingFilm) {
      setPlayFilmState(false);
      return;
    }
    if (targetProgress >= 0.96) {
      lenis.scrollTo(0, { immediate: true });
      targetProgress = 0;
      smoothProgress = 0;
      isAtEnd = false;
    }
    setPlayFilmState(true);
  });

  // Start a Film & Upcoming Chapter Studio Modal
  const openStudioModal = (chapterName?: string) => {
    if (!studioModal) return;
    setPlayFilmState(false);
    if (studioForm) studioForm.hidden = false;
    if (studioSuccess) studioSuccess.hidden = true;
    if (chapterName) {
      if (studioKicker) studioKicker.textContent = 'Upcoming Chapter';
      if (studioTitle) studioTitle.textContent = chapterName;
      if (studioDesc) {
        studioDesc.textContent = `Chapter "${chapterName}" is currently in production at Fire Light Films. Share your project below to preview early reels or start a film with our studio.`;
      }
    } else {
      if (studioKicker) studioKicker.textContent = 'Fire Light Films Studio';
      if (studioTitle) studioTitle.textContent = 'Start a Film';
      if (studioDesc) {
        studioDesc.textContent = 'Tell us about the story you want to bring into the light — brand films, interactive experiences, or cinema campaigns.';
      }
    }
    studioModal.hidden = false;
  };

  const closeStudioModal = () => {
    if (studioModal) studioModal.hidden = true;
  };

  document.getElementById('open-studio-modal')?.addEventListener('click', () => openStudioModal());
  document.getElementById('close-studio-modal')?.addEventListener('click', closeStudioModal);
  document.getElementById('cancel-studio-modal')?.addEventListener('click', closeStudioModal);
  document.getElementById('done-studio-modal')?.addEventListener('click', closeStudioModal);
  studioModal?.addEventListener('click', (e) => {
    if (e.target === studioModal) closeStudioModal();
  });
  studioForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (studioForm) {
      studioForm.reset();
      studioForm.hidden = true;
    }
    if (studioSuccess) studioSuccess.hidden = false;
  });

  // Wire all top nav & bottom timeline chapter jump buttons
  const bindChapterButton = (btn: HTMLButtonElement) => {
    btn.addEventListener('click', () => {
      setPlayFilmState(false);
      if (btn.dataset.openStudio === '1') {
        openStudioModal();
        return;
      }
      if (btn.dataset.upcoming) {
        openStudioModal(btn.dataset.upcoming);
        return;
      }
      const p = Number(btn.dataset.progress ?? '0');
      const maxScroll = Math.max(1, scrollTrack.offsetHeight - window.innerHeight);
      lenis.scrollTo(p * maxScroll, { immediate: reducedMotion });
    });
  };
  topChapterButtons.forEach(bindChapterButton);
  timelineButtons.forEach(bindChapterButton);

  // Optional VFX Chroma-Key Calibration Drawer ('K' key or ?chroma=1)
  const inspector = document.getElementById('chroma-inspector') as HTMLElement;
  const inspectorClose = document.getElementById('inspector-close') as HTMLButtonElement;
  if (new URLSearchParams(window.location.search).get('chroma') === '1') {
    inspector.hidden = false;
  }
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && studioModal && !studioModal.hidden) {
      closeStudioModal();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === 'k') {
      inspector.hidden = !inspector.hidden;
    } else if (key === 'd') {
      stage.toggleDepthOfField();
    }
  });
  inspectorClose.addEventListener('click', () => {
    inspector.hidden = true;
  });

  const bindRange = (id: string, key: 'similarity' | 'smoothness' | 'spillSuppression' | 'edgeColorCorrection' | 'alphaScale') => {
    const input = document.getElementById(id) as HTMLInputElement | null;
    if (!input) return;
    input.addEventListener('input', () => {
      stage.updateChromaParams({ [key]: parseFloat(input.value) });
    });
  };
  bindRange('ctrl-similarity', 'similarity');
  bindRange('ctrl-smoothness', 'smoothness');
  bindRange('ctrl-spill', 'spillSuppression');
  bindRange('ctrl-edge', 'edgeColorCorrection');
  bindRange('ctrl-alpha', 'alphaScale');

  // Resize handling
  let resizeTimer = 0;
  const handleResize = () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      stage.setSize(window.innerWidth, window.innerHeight);
      ScrollTrigger.refresh();
    }, 80);
  };
  window.addEventListener('resize', handleResize);

  const smoothstep01 = (v: number, edge0: number, edge1: number): number => {
    const t = Math.max(0, Math.min(1, (v - edge0) / Math.max(0.0001, edge1 - edge0)));
    return t * t * (3 - 2 * t);
  };

  // Typography & UI updater derived strictly from single master progress P (0..1)
  const updateTypographyAndUI = (p: number) => {
    if (p > 0.02) {
      scrollPrompt.classList.add('is-hidden');
    } else {
      scrollPrompt.classList.remove('is-hidden');
    }

    quoteOpening.setAttribute('aria-hidden', p > 0.012 && p < 0.095 ? 'false' : 'true');
    quoteFinale.setAttribute('aria-hidden', p > 0.23 && p < 0.335 ? 'false' : 'true');
    quoteShadows?.setAttribute('aria-hidden', p > 0.365 && p < 0.455 ? 'false' : 'true');
    quoteLantern?.setAttribute('aria-hidden', p > 0.602 && p < 0.708 ? 'false' : 'true');
    quoteCinema?.setAttribute('aria-hidden', p > 0.742 && p < 0.870 ? 'false' : 'true');

    // Section 04: The Zoetrope editorial typography reveal, gentle scroll drift, and quick dissolve into the golden-ring zoom
    if (zoetropeEditorial) {
      const zIn = smoothstep01(p, 0.468, 0.506);
      const zOut = 1.0 - smoothstep01(p, 0.550, 0.580);
      const zVis = zIn * zOut;
      const zDrift = Math.max(0, Math.min(1, (p - 0.495) / 0.075));
      zoetropeEditorial.style.opacity = zVis.toFixed(4);
      zoetropeEditorial.setAttribute('aria-hidden', zVis > 0.2 ? 'false' : 'true');

      if (!reducedMotion && zVis > 0.001) {
        const exitPull = (1 - zOut) * 18;
        const topY = (1 - zIn) * -14 - zDrift * 3 - exitPull;
        const headY = (1 - zIn) * 26 - zDrift * 7 + exitPull;
        const capY = (1 - zIn) * 20 - zDrift * 5 + exitPull;
        if (zoetropeTopEyebrow) {
          zoetropeTopEyebrow.style.transform = `translate3d(-50%, ${topY.toFixed(2)}px, 0)`;
        }
        if (zoetropeHeadlineBlock) {
          zoetropeHeadlineBlock.style.transform = `translate3d(0, ${headY.toFixed(2)}px, 0)`;
        }
        if (zoetropeCaption) {
          zoetropeCaption.style.transform = `translate3d(0, ${capY.toFixed(2)}px, 0)`;
        }
      }
    }

    // Section 05: The Lantern editorial caption reveal, parallax lift, and clean fade out before optical flash peak
    if (lanternEditorial) {
      const lIn = smoothstep01(p, 0.602, 0.640);
      const lOut = 1.0 - smoothstep01(p, 0.680, 0.708);
      const lVis = lIn * lOut;
      const lDrift = Math.max(0, Math.min(1, (p - 0.620) / 0.080));
      lanternEditorial.style.opacity = lVis.toFixed(4);
      lanternEditorial.setAttribute('aria-hidden', lVis > 0.2 ? 'false' : 'true');
      if (!reducedMotion && lVis > 0.001 && lanternCaption) {
        const capY = (1 - lIn) * 20 - lDrift * 6 + (1 - lOut) * 12;
        lanternCaption.style.transform = `translate3d(0, ${capY.toFixed(2)}px, 0)`;
      }
    }

    // Section 06: The Cinema editorial caption reveal, parallax drift, and smooth exit into the silver-screen portal
    if (cinemaEditorial) {
      const cIn = smoothstep01(p, 0.742, 0.778);
      const cOut = 1.0 - smoothstep01(p, 0.840, 0.870);
      const cVis = cIn * cOut;
      const cDrift = Math.max(0, Math.min(1, (p - 0.752) / 0.096));
      cinemaEditorial.style.opacity = cVis.toFixed(4);
      cinemaEditorial.setAttribute('aria-hidden', cVis > 0.2 ? 'false' : 'true');
      if (!reducedMotion && cVis > 0.001 && cinemaCaption) {
        const capY = (1 - cIn) * 22 - cDrift * 8 + (1 - cOut) * 18;
        const capX = (cDrift - 0.5) * -10;
        cinemaCaption.style.transform = `translate3d(${capX.toFixed(2)}px, ${capY.toFixed(2)}px, 0)`;
      }
    }

    // Section 07: The Studio staggered grand-finale editorial reveal synced to Fire Light Films logo ignition
    if (studioEditorial) {
      const sContainer = smoothstep01(p, 0.892, 0.916);
      const eyebrowIn = smoothstep01(p, 0.898, 0.942);
      const titleIn = smoothstep01(p, 0.922, 0.968);
      const tagIn = smoothstep01(p, 0.946, 0.986);
      studioEditorial.style.opacity = sContainer.toFixed(4);
      studioEditorial.setAttribute('aria-hidden', titleIn > 0.2 ? 'false' : 'true');

      if (studioEyebrow) {
        studioEyebrow.style.opacity = eyebrowIn.toFixed(4);
        if (!reducedMotion) {
          const eyY = (1 - eyebrowIn) * -16;
          studioEyebrow.style.transform = `translate3d(-50%, ${eyY.toFixed(2)}px, 0)`;
        }
      }
      if (studioTitleBlock) {
        studioTitleBlock.style.opacity = titleIn.toFixed(4);
        if (!reducedMotion) {
          const titleY = (1 - titleIn) * 28;
          const titleScale = 0.93 + titleIn * 0.07;
          studioTitleBlock.style.transform = `translate3d(-50%, ${titleY.toFixed(2)}px, 0) scale(${titleScale.toFixed(4)})`;
        }
      }
      if (studioTagline) {
        studioTagline.style.opacity = tagIn.toFixed(4);
        if (!reducedMotion) {
          const tagY = (1 - tagIn) * 12;
          studioTagline.style.transform = `translate3d(0, ${tagY.toFixed(2)}px, 0)`;
        }
      }
    }

    // Lift dark film vignette during blinding optical transitions so light sweeps edge-to-edge
    if (filmVignette) {
      const flashIn = smoothstep01(p, 0.692, 0.720);
      const flashOut = 1.0 - smoothstep01(p, 0.720, 0.754);
      const flashBell = Math.min(flashIn, flashOut);
      const portalIn = smoothstep01(p, 0.854, 0.888);
      const portalOut = 1.0 - smoothstep01(p, 0.888, 0.924);
      const portalBell = Math.min(portalIn, portalOut);
      const lift = Math.max(flashBell * 0.96, portalBell * 0.55);
      filmVignette.style.opacity = (1.0 - lift).toFixed(3);
    }

    // Switch bottom-right button cleanly to "Replay Film" on Section 07 finale
    const nowAtEnd = p >= 0.965;
    if (nowAtEnd !== isAtEnd) {
      isAtEnd = nowAtEnd;
      syncPlayLabel();
    }

    // Bottom hairline progress
    progressFill.style.transform = `scaleX(${p.toFixed(4)})`;

    // Active chapter indicator across all 7 live chapters:
    //   0 -> The Spark   (0.000..0.200)
    //   1 -> The Fire    (0.200..0.352)
    //   2 -> Shadows     (0.352..0.468)
    //   3 -> Zoetrope    (0.468..0.585)
    //   4 -> The Lantern (0.585..0.720)
    //   5 -> The Cinema  (0.720..0.888)
    //   6 -> The Studio  (0.888..1.000)
    const activeChapter =
      p < 0.20
        ? '0'
        : p < 0.352
          ? '1'
          : p < 0.468
            ? '2'
            : p < 0.585
              ? '3'
              : p < 0.720
                ? '4'
                : p < 0.888
                  ? '5'
                  : '6';
    topChapterButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.chapter === activeChapter);
    });
    timelineButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.chapter === activeChapter);
    });
  };

  // Single synchronized render loop (GPU: full 60fps rAF; Software WebGL: fence-paced afterDraw)
  const tick = (now: number) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    // Auto-play cinema scroll when "Play Film" is active
    if (isPlayingFilm) {
      const maxScroll = Math.max(1, scrollTrack.offsetHeight - window.innerHeight);
      const nextY = window.scrollY + maxScroll * dt * 0.020;
      if (nextY >= maxScroll) {
        window.scrollTo({ top: maxScroll, behavior: 'instant' });
        setPlayFilmState(false);
      } else {
        window.scrollTo({ top: nextY, behavior: 'instant' });
      }
      ScrollTrigger.update();
    }

    lenis.raf(now);

    // Frame-rate-independent exponential progress interpolation
    if (reducedMotion) {
      smoothProgress = targetProgress;
    } else {
      const alpha = 1 - Math.exp(-10.5 * dt);
      smoothProgress += (targetProgress - smoothProgress) * alpha;
      if (Math.abs(targetProgress - smoothProgress) < 0.0001) {
        smoothProgress = targetProgress;
      }
    }

    const deltaP = smoothProgress - prevSmoothProgress;
    if (Math.abs(deltaP) > 0.00002) {
      scrollDirection = deltaP >= 0 ? 1 : -1;
      stage.markDirty();
    }
    prevSmoothProgress = smoothProgress;

    const isScrolling = Math.abs(targetProgress - smoothProgress) > 0.0002;
    stage.renderStep(smoothProgress, scrollDirection, isScrolling);
    updateTypographyAndUI(smoothProgress);

    if (stage.isSoftwareGl) {
      stage.afterDraw(() => tick(performance.now()));
    } else {
      requestAnimationFrame(tick);
    }
  };

  // Render initial opening frame before dismissing poster
  stage.renderStep(0, 1, false);
  updateTypographyAndUI(0);
  poster.classList.add('is-ready');

  if (stage.isSoftwareGl) {
    stage.afterDraw(() => tick(performance.now()));
  } else {
    requestAnimationFrame(tick);
  }
}

init().catch((err) => {
  console.error('Initialization failed:', err);
  const poster = document.getElementById('cinematic-poster');
  const fallback = document.getElementById('webgl-fallback');
  poster?.classList.add('is-ready');
  if (fallback) fallback.hidden = false;
});
