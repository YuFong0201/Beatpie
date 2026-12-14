import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { audioEngine, BOOT_JINGLE_STEPS } from '../audio/audioEngine';
import { useI18n } from '../i18n/useI18n';
import { useProjectStore } from '../store/useProjectStore';

const BRAND_LETTERS = ['B', 'E', 'A', 'T', 'P', 'I', 'E'];

type SplashPhase = 'probing' | 'waiting_gesture' | 'playing' | 'done';

/**
 * BeatPie Studio Rhythm-Synced Brand Splash Intro:
 * - Probes browser Autoplay Policy on mount:
 *   - In Tauri desktop / allowed browsers: immediately plays the 5-note BeatPie
 *     boot jingle (C5->E5->G5->A5->C6+chord) synced 1:1 with the GSAP reveal.
 *   - In browsers that block unmuted autoplay: displays a minimalist pulsing
 *     center hub so a single tap or keypress unlocks Web Audio and launches the
 *     synchronized audio + animation reveal with 100% audible feedback.
 * - Beat 4 stages the detached Safety Orange slice, and Beat 5 magnetically
 *   snaps it home into the complete circular BeatPie Logo!
 */
export function StartOverlay() {
  const { t } = useI18n();
  const setIsAudioUnlocked = useProjectStore((s) => s.setIsAudioUnlocked);
  const [phase, setPhase] = useState<SplashPhase>('probing');

  const rootRef = useRef<HTMLDivElement | null>(null);
  const emblemRef = useRef<SVGGElement | null>(null);
  const discRef = useRef<SVGCircleElement | null>(null);
  const axleRef = useRef<SVGCircleElement | null>(null);
  const q1Ref = useRef<SVGPathElement | null>(null); // Top-left 9-12
  const q2Ref = useRef<SVGPathElement | null>(null); // Bottom-left 6-9
  const q3Ref = useRef<SVGPathElement | null>(null); // Bottom-right 3-6
  const orangeSliceRef = useRef<SVGPathElement | null>(null); // Top-right 12-3 (snaps into complete circle!)
  const ripple1Ref = useRef<SVGCircleElement | null>(null);
  const ripple2Ref = useRef<SVGCircleElement | null>(null);
  const letterRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const subRef = useRef<HTMLDivElement | null>(null);
  const dotRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const startedRef = useRef(false);

  const runSyncedAnimation = useCallback(() => {
    if (timelineRef.current) {
      timelineRef.current.kill();
    }

    const t0 = BOOT_JINGLE_STEPS[0].offsetSec; // 0.14s (C5)
    const t1 = BOOT_JINGLE_STEPS[1].offsetSec; // 0.30s (E5)
    const t2 = BOOT_JINGLE_STEPS[2].offsetSec; // 0.46s (G5)
    const t3 = BOOT_JINGLE_STEPS[3].offsetSec; // 0.62s (A5)
    const t4 = BOOT_JINGLE_STEPS[4].offsetSec; // 0.86s (C6 + chord)

    const tl = gsap.timeline({
      onComplete: () => {
        setPhase('done');
      },
    });
    timelineRef.current = tl;

    // Reset initial states
    gsap.set(discRef.current, { scale: 0, svgOrigin: '60 60' });
    gsap.set(axleRef.current, { scale: 0, svgOrigin: '60 60' });
    gsap.set([q1Ref.current, q2Ref.current, q3Ref.current], {
      scale: 0.35,
      opacity: 0,
      svgOrigin: '60 60',
    });
    // Orange slice starts further out to the upper-right, stages detached on Beat 4, then locks home on Beat 5!
    gsap.set(orangeSliceRef.current, {
      x: 24,
      y: -24,
      scale: 0.45,
      opacity: 0,
      svgOrigin: '60 60',
    });
    gsap.set([ripple1Ref.current, ripple2Ref.current], {
      scale: 0.35,
      opacity: 0,
      svgOrigin: '60 60',
    });
    gsap.set(letterRefs.current, { y: 18, opacity: 0 });
    gsap.set(subRef.current, { y: 8, opacity: 0 });

    // Beat 1 (C5): Disc + Axle + Quadrant 1 (Top-Left)
    tl.to(
      [discRef.current, axleRef.current],
      { scale: 1, duration: 0.24, ease: 'back.out(2.2)' },
      t0
    )
      .to(
        q1Ref.current,
        { scale: 1, opacity: 1, duration: 0.22, ease: 'back.out(2.1)' },
        t0
      )
      .to(
        dotRefs.current[0],
        { backgroundColor: '#FF4D00', scale: 1.35, duration: 0.12 },
        t0
      )
      .to(dotRefs.current[0], { scale: 1, duration: 0.14 }, t0 + 0.12);

    // Beat 2 (E5): Quadrant 2 (Bottom-Left) + Subtle Ripple 1
    tl.to(
      q2Ref.current,
      { scale: 1, opacity: 1, duration: 0.22, ease: 'back.out(2.1)' },
      t1
    )
      .fromTo(
        ripple1Ref.current,
        { scale: 0.45, opacity: 0.5 },
        { scale: 1.32, opacity: 0, duration: 0.55, ease: 'power2.out' },
        t1
      )
      .to(
        dotRefs.current[1],
        { backgroundColor: '#FF4D00', scale: 1.35, duration: 0.12 },
        t1
      )
      .to(dotRefs.current[1], { scale: 1, duration: 0.14 }, t1 + 0.12);

    // Beat 3 (G5): Quadrant 3 (Bottom-Right)
    tl.to(
      q3Ref.current,
      { scale: 1, opacity: 1, duration: 0.22, ease: 'back.out(2.1)' },
      t2
    )
      .to(
        dotRefs.current[2],
        { backgroundColor: '#FF4D00', scale: 1.35, duration: 0.12 },
        t2
      )
      .to(dotRefs.current[2], { scale: 1, duration: 0.14 }, t2 + 0.12);

    // Beat 4 (A5): Safety Orange 1/4 slice glides into poised detached position (+9, -9)
    tl.to(
      orangeSliceRef.current,
      {
        x: 9,
        y: -9,
        scale: 1,
        opacity: 1,
        duration: 0.22,
        ease: 'back.out(2.1)',
      },
      t3
    )
      .to(
        dotRefs.current[3],
        { backgroundColor: '#FF4D00', scale: 1.35, duration: 0.12 },
        t3
      )
      .to(dotRefs.current[3], { scale: 1, duration: 0.14 }, t3 + 0.12);

    // Beat 5 (C6 + Shimmer Chord): Orange slice SNAPS HOME (x:0, y:0) to form the complete circular logo!
    tl.to(
      orangeSliceRef.current,
      {
        x: 0,
        y: 0,
        duration: 0.2,
        ease: 'back.out(2.6)',
      },
      t4
    )
      .to(
        emblemRef.current,
        { scale: 1.08, duration: 0.13, ease: 'power2.out', svgOrigin: '60 60' },
        t4 + 0.04
      )
      .to(
        emblemRef.current,
        {
          scale: 1,
          duration: 0.36,
          ease: 'elastic.out(1, 0.5)',
          svgOrigin: '60 60',
        },
        t4 + 0.17
      )
      .fromTo(
        ripple2Ref.current,
        { scale: 0.58, opacity: 0.85 },
        { scale: 1.65, opacity: 0, duration: 0.72, ease: 'power2.out' },
        t4 + 0.03
      )
      .to(
        letterRefs.current,
        {
          y: 0,
          opacity: 1,
          duration: 0.32,
          stagger: 0.035,
          ease: 'back.out(1.8)',
        },
        t4 + 0.04
      )
      .to(
        subRef.current,
        { y: 0, opacity: 1, duration: 0.3, ease: 'power2.out' },
        t4 + 0.26
      )
      .to(
        dotRefs.current[4],
        { backgroundColor: '#FF4D00', scale: 1.45, duration: 0.14 },
        t4
      )
      .to(dotRefs.current[4], { scale: 1, duration: 0.18 }, t4 + 0.14);

    // Smooth fade-out into the workspace
    tl.to(
      rootRef.current,
      {
        opacity: 0,
        scale: 1.025,
        duration: 0.42,
        ease: 'power2.inOut',
      },
      1.85
    );
  }, []);

  const launchIntroWithAudio = useCallback(async () => {
    if (startedRef.current) return;
    startedRef.current = true;
    setPhase('playing');
    const played = await audioEngine.playBootJingle();
    if (played) {
      setIsAudioUnlocked(true);
    }
    requestAnimationFrame(() => {
      runSyncedAnimation();
    });
  }, [runSyncedAnimation, setIsAudioUnlocked]);

  // On mount, test if autoplay is permitted (e.g. Tauri desktop); otherwise pause cleanly at standby orb
  useEffect(() => {
    let cancelled = false;
    void audioEngine.playBootJingle().then((played) => {
      if (cancelled || startedRef.current) return;
      if (played) {
        startedRef.current = true;
        setIsAudioUnlocked(true);
        setPhase('playing');
        requestAnimationFrame(() => {
          runSyncedAnimation();
        });
      } else {
        setPhase('waiting_gesture');
      }
    });

    return () => {
      cancelled = true;
      timelineRef.current?.kill();
    };
  }, [runSyncedAnimation, setIsAudioUnlocked]);

  // Also allow pressing Space / Enter during waiting_gesture to launch the audio-synced intro
  useEffect(() => {
    if (phase !== 'waiting_gesture') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        void launchIntroWithAudio();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, launchIntroWithAudio]);

  if (phase === 'done') return null;

  return (
    <div
      ref={rootRef}
      data-testid="boot-splash"
      onPointerDown={() => {
        if (phase === 'waiting_gesture') {
          void launchIntroWithAudio();
        } else if (phase === 'playing') {
          timelineRef.current?.kill();
          setPhase('done');
        }
      }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#EAE8E3] select-none cursor-pointer overflow-hidden"
    >
      {/* Subtle geometric studio crosshair backdrop */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-25">
        <div className="w-[420px] h-[420px] rounded-full border border-[#B8B4A8]" />
        <div className="absolute w-[280px] h-[280px] rounded-full border border-[#C8C3B6]" />
      </div>

      {phase === 'waiting_gesture' || phase === 'probing' ? (
        /* Minimalist Standby Pulse Orb (unlocks browser audio so the 5-note jingle plays 100% audibly) */
        <div className="relative flex flex-col items-center gap-6">
          <div className="relative w-32 h-32 flex items-center justify-center">
            <span className="absolute inset-2 rounded-full border-2 border-[#FF4D00]/40 animate-ping" />
            <span className="absolute inset-5 rounded-full bg-[#DCD9D0] shadow-[inset_0_2px_6px_rgba(28,28,30,0.12)]" />
            <span className="relative w-12 h-12 rounded-full bg-[#1C1C1E] flex items-center justify-center shadow-lg">
              <span className="w-4 h-4 rounded-full bg-[#FF4D00]" />
            </span>
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <span className="font-sans font-black text-2xl tracking-[0.14em] text-[#1C1C1E]">
              BEATPIE
            </span>
            <span className="font-mono-tech text-[11px] font-bold tracking-[0.24em] text-[#7A776E]">
              {phase === 'waiting_gesture'
                ? t.splash.tapToStart
                : t.splash.loading}
            </span>
          </div>
        </div>
      ) : (
        /* Synchronized 5-Beat Brand Logo & Wordmark Reveal */
        <div className="relative flex flex-col items-center gap-5">
          <svg
            viewBox="0 0 120 120"
            className="w-32 h-32 sm:w-36 sm:h-36 overflow-visible"
            fill="none"
            aria-hidden="true"
          >
            {/* Soundwave ripples synced to Beats 2 & 5 */}
            <circle
              ref={ripple1Ref}
              cx="60"
              cy="60"
              r="46"
              stroke="#1C1C1E"
              strokeWidth="1.5"
            />
            <circle
              ref={ripple2Ref}
              cx="60"
              cy="60"
              r="48"
              stroke="#FF4D00"
              strokeWidth="2.5"
            />

            <g ref={emblemRef}>
              {/* Recessed matte stone circular bed */}
              <circle ref={discRef} cx="60" cy="60" r="52" fill="#DCD9D0" />

              {/* Quadrant 1 (Top-Left, 9 -> 12 o'clock) - Beat 1 */}
              <path
                ref={q1Ref}
                d="M 18 58 A 42 42 0 0 1 58 18 L 58 39 A 21 21 0 0 0 39 58 Z"
                fill="#1C1C1E"
              />
              {/* Quadrant 2 (Bottom-Left, 6 -> 9 o'clock) - Beat 2 */}
              <path
                ref={q2Ref}
                d="M 58 102 A 42 42 0 0 1 18 62 L 39 62 A 21 21 0 0 0 58 81 Z"
                fill="#1C1C1E"
              />
              {/* Quadrant 3 (Bottom-Right, 3 -> 6 o'clock) - Beat 3 */}
              <path
                ref={q3Ref}
                d="M 102 62 A 42 42 0 0 1 62 102 L 62 81 A 21 21 0 0 0 81 62 Z"
                fill="#1C1C1E"
              />
              {/* Quadrant 4 (Top-Right, 12 -> 3 o'clock) Safety Orange - stages Beat 4, snaps COMPLETE on Beat 5 */}
              <path
                ref={orangeSliceRef}
                d="M 62 18 A 42 42 0 0 1 102 58 L 81 58 A 21 21 0 0 0 62 39 Z"
                fill="#FF4D00"
              />

              {/* Center carbon axle */}
              <circle ref={axleRef} cx="60" cy="60" r="8" fill="#1C1C1E" />
            </g>
          </svg>

          {/* Cascading Sans-Serif Wordmark */}
          <div className="flex flex-col items-center">
            <div className="flex items-center gap-1.5">
              {BRAND_LETTERS.map((ch, idx) => (
                <span
                  key={`${ch}-${idx}`}
                  ref={(el) => {
                    letterRefs.current[idx] = el;
                  }}
                  className="font-sans font-black text-3xl sm:text-4xl tracking-[0.06em] text-[#1C1C1E] leading-none inline-block"
                >
                  {ch}
                </span>
              ))}
            </div>
            <div
              ref={subRef}
              className="font-sans font-bold text-[11px] tracking-[0.38em] text-[#7A776E] mt-2"
            >
              SOUND LAB
            </div>
          </div>

          {/* 5-Beat Sequencer Step LEDs synchronized with the 5-note jingle */}
          <div className="flex items-center gap-2.5 mt-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                ref={(el) => {
                  dotRefs.current[i] = el;
                }}
                className="w-2.5 h-2.5 rounded-full bg-[#C8C3B6] transition-colors"
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
