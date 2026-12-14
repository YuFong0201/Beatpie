import { useEffect, useRef, useState } from 'react';
import { audioEngine } from '../../audio/audioEngine';
import { useProjectStore } from '../../store/useProjectStore';

export interface RiveDancerProps {
  riveAssetPath?: string;
  compact?: boolean;
}

type DanceStyle = 'chill' | 'groove' | 'hype';
type StyleOverride = 'auto' | DanceStyle;

const STYLE_CYCLE: readonly StyleOverride[] = ['auto', 'hype', 'groove', 'chill'];

function resolveDanceStyle(bpm: number, override: StyleOverride): DanceStyle {
  if (override !== 'auto') return override;
  if (bpm <= 85) return 'chill';
  if (bpm >= 116) return 'hype';
  return 'groove';
}

/**
 * BeatPie Micro-OLED Rhythm Mascot.
 * - Driven continuously by `audioEngine.onPlayheadUpdate()` (phase-locked to Tone.Transport)
 *   so multi-track dense rhythms never cause jitter or twitching.
 * - Adapts silhouette choreography & facial expression across 3 tempo styles (chill / groove / hype).
 * - Supports idle breathing/blinking and click-to-spin interactive easter egg.
 */
export function RiveDancer({
  riveAssetPath = './assets/rive/dancer.riv',
  compact = false,
}: RiveDancerProps) {
  const isPlaying = useProjectStore((s) => s.isPlaying);
  const bpm = useProjectStore((s) => s.bpm);
  const beatsPerBar = useProjectStore((s) => s.beatsPerBar);

  const [beatCount, setBeatCount] = useState(0);
  const [styleOverride, setStyleOverride] = useState<StyleOverride>('auto');

  const isPlayingRef = useRef(isPlaying);
  const bpmRef = useRef(bpm);
  const beatsPerBarRef = useRef(beatsPerBar);
  const styleOverrideRef = useRef<StyleOverride>(styleOverride);
  const lastBarProgressRef = useRef(0);
  const spinStartTimeRef = useRef<number | null>(null);

  isPlayingRef.current = isPlaying;
  bpmRef.current = bpm;
  beatsPerBarRef.current = beatsPerBar;
  styleOverrideRef.current = styleOverride;

  // Direct SVG element refs for zero-rerender 60fps OLED animation
  const rootRef = useRef<SVGGElement | null>(null);
  const bodyRef = useRef<SVGGElement | null>(null);
  const antennaRef = useRef<SVGGElement | null>(null);
  const leftArmRef = useRef<SVGGElement | null>(null);
  const rightArmRef = useRef<SVGGElement | null>(null);
  const leftLegRef = useRef<SVGLineElement | null>(null);
  const rightLegRef = useRef<SVGLineElement | null>(null);
  const shadowRef = useRef<SVGEllipseElement | null>(null);
  const faceRef = useRef<SVGGElement | null>(null);
  const eyesNormalRef = useRef<SVGGElement | null>(null);
  const eyesChillRef = useRef<SVGGElement | null>(null);
  const eyesHypeRef = useRef<SVGGElement | null>(null);
  const mouthIdleRef = useRef<SVGPathElement | null>(null);
  const mouthSmileRef = useRef<SVGPathElement | null>(null);
  const mouthOpenRef = useRef<SVGPathElement | null>(null);
  const noteLeftRef = useRef<SVGGElement | null>(null);
  const noteRightRef = useRef<SVGGElement | null>(null);

  // Keep beatCount updated for telemetry/testing without interrupting motion
  useEffect(() => {
    return audioEngine.onBeatTrigger((event) => {
      if (event.isRest || !event.hasNote) return;
      setBeatCount((c) => c + 1);
    });
  }, []);

  const applyPose = (
    barProgress: number,
    playing: boolean,
    nowMs: number
  ) => {
    const root = rootRef.current;
    const body = bodyRef.current;
    const antenna = antennaRef.current;
    const leftArm = leftArmRef.current;
    const rightArm = rightArmRef.current;
    const leftLeg = leftLegRef.current;
    const rightLeg = rightLegRef.current;
    const shadow = shadowRef.current;
    const face = faceRef.current;
    if (
      !root ||
      !body ||
      !antenna ||
      !leftArm ||
      !rightArm ||
      !leftLeg ||
      !rightLeg ||
      !shadow ||
      !face
    ) {
      return;
    }

    const style = resolveDanceStyle(bpmRef.current, styleOverrideRef.current);
    const bpb = Math.max(1, beatsPerBarRef.current);

    // Click-to-spin 480ms celebration overlay
    let spinAngle = 0;
    let spinLift = 0;
    let isSpinning = false;
    if (spinStartTimeRef.current !== null) {
      const elapsed = nowMs - spinStartTimeRef.current;
      if (elapsed >= 480) {
        spinStartTimeRef.current = null;
      } else {
        isSpinning = true;
        const p = elapsed / 480;
        // Ease-out cubic spin + parabolic jump arc
        const eased = 1 - Math.pow(1 - p, 3);
        spinAngle = eased * 360;
        spinLift = Math.sin(p * Math.PI) * 9.5;
      }
    }

    let swayX = 0;
    let bounceY = 0;
    let tilt = 0;
    let scaleX = 1;
    let scaleY = 1;
    let leftArmRot = 8;
    let rightArmRot = -8;
    let antennaRot = 0;
    let leftFootY = -1;
    let rightFootY = -1;
    let faceX = 0;
    let faceY = 0;
    let eyeMode: 'normal' | 'chill' | 'hype' = 'normal';
    let eyeScaleY = 1;
    let mouthMode: 'idle' | 'smile' | 'open' = 'idle';
    let showNotes = false;
    let notePhase = 0;

    if (playing) {
      const beatFloat = barProgress * bpb;
      const beatIndex = Math.floor(beatFloat) % bpb;
      const beatPhase = beatFloat - Math.floor(beatFloat);
      const isDownbeat = beatIndex === 0;
      const barRad = barProgress * Math.PI * 2;
      const twoBeatRad = beatFloat * Math.PI;

      if (style === 'chill') {
        const sway = Math.sin(barRad);
        const softBounce = Math.pow(Math.sin(beatPhase * Math.PI), 1.35);
        swayX = sway * 6.5;
        bounceY = -softBounce * (isDownbeat ? 2.6 : 1.4);
        tilt = sway * 11;
        scaleY = 1 + (softBounce - 0.3) * 0.07;
        scaleX = 1 - (softBounce - 0.3) * 0.05;
        leftArmRot = -24 + Math.sin(barRad + 0.5) * 32;
        rightArmRot = 24 + Math.sin(barRad + 0.5) * 32;
        antennaRot = Math.sin(barRad - 0.75) * 20;
        leftFootY = -1 - Math.max(0, -sway) * 1.4;
        rightFootY = -1 - Math.max(0, sway) * 1.4;
        faceX = sway * 1.4;
        eyeMode = 'chill';
        mouthMode = 'smile';
      } else if (style === 'groove') {
        const hop = Math.sin(Math.pow(beatPhase, 0.72) * Math.PI);
        const alt = Math.sin(beatFloat * Math.PI * 0.5);
        const pump = Math.cos(twoBeatRad);
        const jumpHeight = isDownbeat ? 6.2 : 3.6;

        swayX = alt * 4.5;
        bounceY = -hop * jumpHeight;
        tilt = alt * 8.5;
        const stretch = (hop - 0.32) * (isDownbeat ? 0.16 : 0.11);
        scaleY = 1 + stretch;
        scaleX = 1 - stretch * 0.7;

        leftArmRot = -22 + pump * 36;
        rightArmRot = 22 + pump * 36;
        antennaRot = -tilt * 1.35 + Math.sin(twoBeatRad - 0.8) * 14;
        leftFootY = -1 - Math.max(0, pump) * 2.2 - hop * 1.1;
        rightFootY = -1 - Math.max(0, -pump) * 2.2 - hop * 1.1;
        faceX = alt * 1.5;
        faceY = -hop * 0.8;
        eyeMode = isDownbeat && hop > 0.55 ? 'hype' : 'normal';
        mouthMode = isDownbeat && hop > 0.35 ? 'open' : 'smile';
      } else {
        // 'hype'
        const hop = Math.sin(Math.pow(beatPhase, 0.65) * Math.PI);
        const alt = Math.sin(twoBeatRad);
        const jumpHeight = isDownbeat ? 8.2 : 5.4;

        swayX = alt * 4.0;
        bounceY = -hop * jumpHeight;
        tilt = alt * 10;
        const stretch = (hop - 0.3) * (isDownbeat ? 0.19 : 0.14);
        scaleY = 1 + stretch;
        scaleX = 1 - stretch * 0.72;

        leftArmRot = -46 - hop * 30;
        rightArmRot = 46 + hop * 30;
        antennaRot = -tilt * 1.5 + Math.sin(twoBeatRad * 2 - 0.6) * 16;
        leftFootY = -1 - hop * 2.8;
        rightFootY = -1 - hop * 2.8;
        faceX = alt * 1.2;
        faceY = -hop * 1.0;
        eyeMode = 'hype';
        mouthMode = 'open';
        showNotes = true;
        notePhase = barProgress;
      }
    } else {
      // Idle: alive breathing, natural blinking every ~3.4s, gentle look-around
      const tSec = nowMs * 0.001;
      const breath = Math.sin(tSec * 2.2);
      const look = Math.sin(tSec * 0.65);
      const blinkCycle = tSec % 3.4;
      const isBlinking = blinkCycle > 3.26;

      bounceY = -Math.max(0, breath) * 0.6;
      scaleY = 1 + breath * 0.03;
      scaleX = 1 - breath * 0.02;
      tilt = look * 3.5;
      leftArmRot = 6 + breath * 5;
      rightArmRot = -6 - breath * 5;
      antennaRot = Math.sin(tSec * 1.7 - 0.5) * 8;
      faceX = look * 1.6;
      eyeScaleY = isBlinking ? 0.14 : 1;
      eyeMode = 'normal';
      mouthMode = 'idle';
    }

    if (isSpinning) {
      bounceY -= spinLift;
      eyeMode = 'hype';
      mouthMode = 'open';
      leftArmRot = -62;
      rightArmRot = 62;
      showNotes = true;
      notePhase = ((nowMs - (spinStartTimeRef.current ?? nowMs)) / 480) % 1;
    }

    const totalLift = Math.max(0, -bounceY);
    const shadowScale = Math.max(0.45, 1 - totalLift * 0.055);
    const shadowOpacity = Math.max(0.12, 0.34 - totalLift * 0.022);

    root.setAttribute(
      'transform',
      `translate(${(30 + swayX).toFixed(2)}, ${(39 + bounceY).toFixed(2)})`
    );
    body.setAttribute(
      'transform',
      `rotate(${(tilt + spinAngle).toFixed(2)} 0 -15) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`
    );
    antenna.setAttribute(
      'transform',
      `translate(0, -24.5) rotate(${antennaRot.toFixed(2)})`
    );
    leftArm.setAttribute(
      'transform',
      `translate(-8.8, -13.5) rotate(${leftArmRot.toFixed(2)})`
    );
    rightArm.setAttribute(
      'transform',
      `translate(8.8, -13.5) rotate(${rightArmRot.toFixed(2)})`
    );
    leftLeg.setAttribute('y2', leftFootY.toFixed(2));
    rightLeg.setAttribute('y2', rightFootY.toFixed(2));
    shadow.setAttribute('cx', (30 + swayX).toFixed(2));
    shadow.setAttribute('rx', (9.2 * shadowScale).toFixed(2));
    shadow.setAttribute('opacity', shadowOpacity.toFixed(2));
    face.setAttribute(
      'transform',
      `translate(${faceX.toFixed(2)}, ${faceY.toFixed(2)})`
    );

    // Facial expressions
    if (eyesNormalRef.current) {
      eyesNormalRef.current.style.display = eyeMode === 'normal' ? '' : 'none';
      eyesNormalRef.current.setAttribute(
        'transform',
        `translate(0, -16.8) scale(1, ${eyeScaleY.toFixed(2)}) translate(0, 16.8)`
      );
    }
    if (eyesChillRef.current) {
      eyesChillRef.current.style.display = eyeMode === 'chill' ? '' : 'none';
    }
    if (eyesHypeRef.current) {
      eyesHypeRef.current.style.display = eyeMode === 'hype' ? '' : 'none';
    }
    if (mouthIdleRef.current) {
      mouthIdleRef.current.style.display = mouthMode === 'idle' ? '' : 'none';
    }
    if (mouthSmileRef.current) {
      mouthSmileRef.current.style.display = mouthMode === 'smile' ? '' : 'none';
    }
    if (mouthOpenRef.current) {
      mouthOpenRef.current.style.display = mouthMode === 'open' ? '' : 'none';
    }

    // Floating micro music-note particles
    if (noteLeftRef.current && noteRightRef.current) {
      if (showNotes) {
        const p1 = (notePhase * 2) % 1;
        const p2 = (notePhase * 2 + 0.5) % 1;
        const o1 = Math.sin(p1 * Math.PI);
        const o2 = Math.sin(p2 * Math.PI);
        noteLeftRef.current.style.opacity = o1.toFixed(2);
        noteLeftRef.current.setAttribute(
          'transform',
          `translate(${(9 - p1 * 3).toFixed(2)}, ${(17 - p1 * 10).toFixed(2)})`
        );
        noteRightRef.current.style.opacity = o2.toFixed(2);
        noteRightRef.current.setAttribute(
          'transform',
          `translate(${(51 + p2 * 3).toFixed(2)}, ${(17 - p2 * 10).toFixed(2)})`
        );
      } else {
        noteLeftRef.current.style.opacity = '0';
        noteRightRef.current.style.opacity = '0';
      }
    }
  };

  // Phase-locked audio playhead subscription (primary driver while playing)
  useEffect(() => {
    return audioEngine.onPlayheadUpdate((snapshot) => {
      lastBarProgressRef.current = snapshot.barProgress;
      if (isPlayingRef.current) {
        applyPose(snapshot.barProgress, true, performance.now());
      }
    });
  }, []);

  // Lightweight rAF loop strictly for idle breathing/blinking & click-spin
  useEffect(() => {
    let rafId = 0;
    const tick = (now: number) => {
      if (!isPlayingRef.current) {
        applyPose(lastBarProgressRef.current, false, now);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const handleMascotClick = () => {
    spinStartTimeRef.current = performance.now();
    setStyleOverride((prev) => {
      const idx = STYLE_CYCLE.indexOf(prev);
      return STYLE_CYCLE[(idx + 1) % STYLE_CYCLE.length];
    });
  };

  const activeStyle = resolveDanceStyle(bpm, styleOverride);

  return (
    <button
      type="button"
      data-testid="rive-dancer"
      data-rive-src={riveAssetPath}
      data-dancing={isPlaying ? 'true' : 'false'}
      data-dance-style={activeStyle}
      data-beat-count={beatCount}
      onPointerDown={(e) => {
        e.preventDefault();
        handleMascotClick();
      }}
      aria-label="節奏伴舞精靈"
      className={`op-oled h-11 border border-[#343438] hover:border-[#FF4D00]/70 transition-colors items-center justify-center shrink-0 overflow-hidden cursor-pointer select-none p-0 ${
        compact
          ? 'hidden min-[372px]:flex w-11 rounded-xl op-oled-keycap'
          : 'flex w-[60px] rounded-lg'
      }`}
    >
      <svg
        viewBox={compact ? '6 0 48 44' : '0 0 60 44'}
        className={compact ? 'w-11 h-11 block' : 'w-[60px] h-[44px] block'}
        aria-hidden="true"
      >
        {/* Subtle OLED stage floor line */}
        <line
          x1="7"
          y1="39.5"
          x2="53"
          y2="39.5"
          stroke="#2E2E33"
          strokeWidth="1.2"
          strokeLinecap="round"
        />

        {/* Dynamic floor shadow / glow */}
        <ellipse
          ref={shadowRef}
          cx="30"
          cy="39.5"
          rx="9"
          ry="1.5"
          fill="#FF4D00"
          opacity="0.3"
        />

        {/* Floating micro music note particles (visible on hype tempo / click spin) */}
        <g ref={noteLeftRef} style={{ opacity: 0 }}>
          <circle cx="0" cy="2" r="1.4" fill="#FF4D00" />
          <path
            d="M 1.2 2 L 1.2 -2.6 L 3.8 -3.4"
            stroke="#FF4D00"
            strokeWidth="1.1"
            strokeLinecap="round"
            fill="none"
          />
        </g>
        <g ref={noteRightRef} style={{ opacity: 0 }}>
          <circle cx="0" cy="2" r="1.4" fill="#F5F4F0" />
          <path
            d="M 1.2 2 L 1.2 -2.6 L 3.8 -3.4"
            stroke="#F5F4F0"
            strokeWidth="1.1"
            strokeLinecap="round"
            fill="none"
          />
        </g>

        {/* Main 2-head-tall Q-version OLED Rhythm Sprite */}
        <g ref={rootRef} transform="translate(30, 39)">
          <g ref={bodyRef}>
            {/* Stubby bouncing legs */}
            <line
              ref={leftLegRef}
              x1="-4.2"
              y1="-6.8"
              x2="-4.6"
              y2="-1"
              stroke="#FF4D00"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <line
              ref={rightLegRef}
              x1="4.2"
              y1="-6.8"
              x2="4.6"
              y2="-1"
              stroke="#FF4D00"
              strokeWidth="2.8"
              strokeLinecap="round"
            />

            {/* Left waving arm + ivory hand tip */}
            <g ref={leftArmRef} transform="translate(-8.8, -13.5)">
              <path
                d="M 0 0 Q -4.2 1.2 -6.4 -1.6"
                stroke="#FF4D00"
                strokeWidth="2.6"
                strokeLinecap="round"
                fill="none"
              />
              <circle cx="-6.6" cy="-1.8" r="1.4" fill="#F5F4F0" />
            </g>

            {/* Right waving arm + ivory hand tip */}
            <g ref={rightArmRef} transform="translate(8.8, -13.5)">
              <path
                d="M 0 0 Q 4.2 1.2 6.4 -1.6"
                stroke="#FF4D00"
                strokeWidth="2.6"
                strokeLinecap="round"
                fill="none"
              />
              <circle cx="6.6" cy="-1.8" r="1.4" fill="#F5F4F0" />
            </g>

            {/* Musical flag antenna with inertial lag */}
            <g ref={antennaRef} transform="translate(0, -24.5)">
              <path
                d="M 0 0 L 0 -5.2 Q 3.2 -6.2 6.2 -4.2"
                stroke="#FF4D00"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
              <circle cx="6.3" cy="-4.2" r="1.4" fill="#F5F4F0" />
            </g>

            {/* Mini headphone earcups */}
            <rect
              x="-11.4"
              y="-19.2"
              width="2.5"
              height="5.4"
              rx="1.25"
              fill="#FF4D00"
            />
            <rect
              x="8.9"
              y="-19.2"
              width="2.5"
              height="5.4"
              rx="1.25"
              fill="#FF4D00"
            />

            {/* Rounded capsule body */}
            <rect
              x="-9.4"
              y="-24.5"
              width="18.8"
              height="18.2"
              rx="8.8"
              fill="#141416"
              stroke="#FF4D00"
              strokeWidth="2.3"
            />

            {/* Expressive high-contrast face */}
            <g ref={faceRef}>
              {/* Normal / Groove eyes (blinks smoothly in idle) */}
              <g ref={eyesNormalRef}>
                <circle cx="-3.6" cy="-16.8" r="1.65" fill="#F5F4F0" />
                <circle cx="3.6" cy="-16.8" r="1.65" fill="#F5F4F0" />
              </g>

              {/* Chill closed-eye smile (︶ ︶) */}
              <g ref={eyesChillRef} style={{ display: 'none' }}>
                <path
                  d="M -5.4 -16.8 Q -3.6 -14.8 -1.8 -16.8"
                  stroke="#F5F4F0"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  fill="none"
                />
                <path
                  d="M 1.8 -16.8 Q 3.6 -14.8 5.4 -16.8"
                  stroke="#F5F4F0"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  fill="none"
                />
              </g>

              {/* Hype excited eyes (^ ^) */}
              <g ref={eyesHypeRef} style={{ display: 'none' }}>
                <path
                  d="M -5.4 -15.8 Q -3.6 -18.4 -1.8 -15.8"
                  stroke="#F5F4F0"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  fill="none"
                />
                <path
                  d="M 1.8 -15.8 Q 3.6 -18.4 5.4 -15.8"
                  stroke="#F5F4F0"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  fill="none"
                />
              </g>

              {/* Idle calm mouth */}
              <path
                ref={mouthIdleRef}
                d="M -2.6 -11.8 Q 0 -10.8 2.6 -11.8"
                stroke="#FF4D00"
                strokeWidth="1.7"
                strokeLinecap="round"
                fill="none"
              />

              {/* Happy groove mouth */}
              <path
                ref={mouthSmileRef}
                style={{ display: 'none' }}
                d="M -3.4 -12.4 Q 0 -9.4 3.4 -12.4"
                stroke="#FF4D00"
                strokeWidth="1.8"
                strokeLinecap="round"
                fill="none"
              />

              {/* Open joyful singing mouth */}
              <path
                ref={mouthOpenRef}
                style={{ display: 'none' }}
                d="M -3.4 -12.6 Q 0 -8.2 3.4 -12.6 Z"
                fill="#FF4D00"
              />
            </g>
          </g>
        </g>
      </svg>
    </button>
  );
}
