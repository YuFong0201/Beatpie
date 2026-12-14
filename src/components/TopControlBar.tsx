import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Square } from 'lucide-react';
import { audioEngine } from '../audio/audioEngine';
import { useMobilePortrait } from '../hooks/useMobilePortrait';
import {
  selectProjectStateSnapshot,
  useProjectStore,
} from '../store/useProjectStore';
import { buildSongSegments } from '../utils/songTimeline';
import { useI18n } from '../i18n/useI18n';
import { RiveDancer } from './dancer/RiveDancer';
import { ProjectMenuButton } from './ProjectMenuButton';
import { SettingsMenuButton } from './SettingsMenuButton';

function TurtleIcon({ active }: { active: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`w-5 h-5 shrink-0 transition-opacity ${
        active ? 'opacity-100 text-[#FF4D00]' : 'opacity-50 text-[#1C1C1E]'
      }`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 15a7 7 0 0 1 14 0H5Z" />
      <path d="M19 13h2.5a1.5 1.5 0 0 1 0 3H19" />
      <path d="M7 15v3M16 15v3" />
    </svg>
  );
}

function RabbitIcon({ active }: { active: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`w-5 h-5 shrink-0 transition-opacity ${
        active ? 'opacity-100 text-[#FF4D00]' : 'opacity-50 text-[#1C1C1E]'
      }`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 11V4.5a1.5 1.5 0 0 1 3 0V10" />
      <path d="M13 10V4.5a1.5 1.5 0 0 1 3 0V11" />
      <rect x="7" y="10" width="10" height="8" rx="4" />
      <path d="M9 18v2M15 18v2" />
    </svg>
  );
}

/**
 * Hardware Transport Strip:
 * - Left: Brand + 56px Safety Orange Play/Pause + 44px Stop
 * - Center: Draggable Playback Progress Scrubber (bar ticks + Tone.Draw sync)
 * - Right: Tempo Fader + Carbon OLED Readout + WAV Export + OLED Dancer
 */
export function TopControlBar() {
  const { t } = useI18n();
  const isMobilePortrait = useMobilePortrait();
  const [mobileBpmOpen, setMobileBpmOpen] = useState(false);
  const mobileBpmRef = useRef<HTMLDivElement | null>(null);
  const bpm = useProjectStore((s) => s.bpm);
  const beatsPerBar = useProjectStore((s) => s.beatsPerBar);
  const totalBars = useProjectStore((s) => s.totalBars);
  const keySignature = useProjectStore((s) => s.keySignature);
  const playbackMode = useProjectStore((s) => s.playbackMode);
  const loops = useProjectStore((s) => s.loops);
  const timeline = useProjectStore((s) => s.timeline);
  const isPlaying = useProjectStore((s) => s.isPlaying);

  const setBpm = useProjectStore((s) => s.setBpm);
  const setIsPlaying = useProjectStore((s) => s.setIsPlaying);
  const setIsAudioUnlocked = useProjectStore((s) => s.setIsAudioUnlocked);

  const songData = useMemo(
    () => buildSongSegments(timeline, loops),
    [timeline, loops]
  );

  const scrubberTrackRef = useRef<HTMLDivElement | null>(null);
  const scrubberFillRef = useRef<HTMLDivElement | null>(null);
  const scrubberThumbRef = useRef<HTMLDivElement | null>(null);
  const isScrubbingRef = useRef(false);

  useEffect(() => {
    return audioEngine.onPlayheadUpdate((snapshot) => {
      const pct = `${(snapshot.totalProgress * 100).toFixed(3)}%`;
      if (scrubberFillRef.current) {
        scrubberFillRef.current.style.width = pct;
      }
      if (scrubberThumbRef.current) {
        scrubberThumbRef.current.style.left = pct;
      }
    });
  }, []);

  const seekFromClientX = (clientX: number) => {
    const track = scrubberTrackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(0.999, (clientX - rect.left) / rect.width));
    audioEngine.seekProgress(ratio, totalBars, beatsPerBar);
  };

  const handleScrubberPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    isScrubbingRef.current = true;
    seekFromClientX(e.clientX);
    try {
      scrubberTrackRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
  };

  const handleScrubberPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbingRef.current) return;
    e.preventDefault();
    seekFromClientX(e.clientX);
  };

  const handleScrubberPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbingRef.current) return;
    isScrubbingRef.current = false;
    try {
      scrubberTrackRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handlePlayToggle = async () => {
    const state = useProjectStore.getState();
    if (!state.isAudioUnlocked) {
      await audioEngine.unlock();
      setIsAudioUnlocked(true);
    }

    if (useProjectStore.getState().isPlaying) {
      audioEngine.pauseTransport();
      setIsPlaying(false);
    } else {
      audioEngine.startTransport(
        selectProjectStateSnapshot(useProjectStore.getState())
      );
      setIsPlaying(true);
    }
  };

  // Global Spacebar shortcut for Play / Pause
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.key !== ' ') return;
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable ||
          (tag === 'INPUT' && (target as HTMLInputElement).type !== 'range')
        ) {
          return;
        }
      }

      e.preventDefault();
      void handlePlayToggle();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleStop = () => {
    audioEngine.stopTransport();
    setIsPlaying(false);
  };

  useEffect(() => {
    if (!mobileBpmOpen) return;
    const onDown = (e: PointerEvent) => {
      if (
        mobileBpmRef.current &&
        !mobileBpmRef.current.contains(e.target as Node)
      ) {
        setMobileBpmOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [mobileBpmOpen]);

  const barIndices = Array.from({ length: totalBars }, (_, i) => i);

  return (
    <header
      data-testid="top-control-bar"
      className={`op-chassis border-b border-[#CBC7BC] shrink-0 ${
        isMobilePortrait
          ? 'flex flex-col gap-2.5 px-2.5 py-2'
          : 'flex items-center justify-between gap-3 px-6 py-2.5'
      }`}
    >
      <div
        className={
          isMobilePortrait
            ? 'w-full flex items-center justify-between gap-2'
            : 'contents'
        }
      >
        {/* Left: BeatPie geometric emblem + wordmark + Play/Pause + Stop */}
        <div
          className={`flex items-center shrink-0 ${
            isMobilePortrait ? 'gap-1.5' : 'gap-2 sm:gap-3'
          }`}
        >
          <div
            data-testid="brand-logo"
            className="flex items-center gap-2.5 pr-0.5 sm:pr-1.5 select-none"
          >
            {/* Hand-crafted minimalist segmented-pie emblem echoing BeatPie's core concentric geometry */}
            <svg
              viewBox="0 0 36 36"
              className={isMobilePortrait ? 'w-8 h-8 shrink-0' : 'w-9 h-9 shrink-0'}
              fill="none"
              aria-hidden="true"
            >
              {/* Outer subtle recessed ring */}
              <circle cx="18" cy="18" r="16" fill="#DCD9D0" />
              {/* 3/4 carbon charcoal segmented donut body */}
              <path
                d="M 18 5 A 13 13 0 1 0 31 18 L 24 18 A 6 6 0 1 1 18 12 Z"
                fill="#1C1C1E"
              />
              {/* Clean beat divider cuts on the 3/4 carbon arc */}
              <line
                x1="5"
                y1="18"
                x2="12"
                y2="18"
                stroke="#DCD9D0"
                strokeWidth="1.8"
              />
              <line
                x1="18"
                y1="24"
                x2="18"
                y2="31"
                stroke="#DCD9D0"
                strokeWidth="1.8"
              />
              {/* Detached 1/4 Safety Orange pie slice */}
              <path
                d="M 19.6 4.2 A 13 13 0 0 1 31.8 16.4 L 24.8 16.4 A 6 6 0 0 0 19.6 11.2 Z"
                fill="#FF4D00"
              />
              {/* Minimalist center axle dot */}
              <circle cx="18" cy="18" r="2.4" fill="#1C1C1E" />
            </svg>

            {!isMobilePortrait && (
              <div className="flex flex-col justify-center leading-none">
                <span className="font-sans font-black text-[17px] tracking-[0.08em] text-[#1C1C1E]">
                  BEATPIE
                </span>
                <span className="font-sans font-bold text-[9px] tracking-[0.26em] text-[#7A776E] mt-1">
                  SOUND LAB
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="play-toggle-btn"
            data-pressed={isPlaying ? 'true' : 'false'}
            aria-label={isPlaying ? t.common.pause : t.common.play}
            onPointerDown={(e) => {
              e.preventDefault();
              void handlePlayToggle();
            }}
            className={`op-keycap-orange relative rounded-full flex items-center justify-center cursor-pointer shrink-0 ${
              isMobilePortrait
                ? 'w-11 h-11 op-keycap-orange-compact'
                : 'w-14 h-14'
            }`}
          >
            <span
              className={`absolute top-1.5 w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full transition-all ${
                isPlaying
                  ? 'bg-[#FFF5E8] shadow-[0_0_6px_#FFF5E8] opacity-100'
                  : 'bg-[#1C1C1E]/35 opacity-60'
              }`}
            />
            {isPlaying ? (
              <Pause className={isMobilePortrait ? 'w-5 h-5 mt-0.5 fill-current' : 'w-6 h-6 mt-1 fill-current'} />
            ) : (
              <Play className={isMobilePortrait ? 'w-5 h-5 mt-0.5 ml-0.5 fill-current' : 'w-6 h-6 mt-1 ml-0.5 fill-current'} />
            )}
          </button>

          <button
            type="button"
            data-testid="stop-btn"
            aria-label={t.common.stop}
            onPointerDown={(e) => {
              e.preventDefault();
              handleStop();
            }}
            className="op-keycap w-11 h-11 rounded-xl flex items-center justify-center cursor-pointer shrink-0"
          >
            <Square className="w-4 h-4 fill-[#1C1C1E] text-[#1C1C1E]" />
          </button>
        </div>

        {/* Mobile Portrait Dancing Mascot (shown automatically whenever horizontal space permits) */}
        {isMobilePortrait && <RiveDancer compact />}

        {/* Desktop/Tablet Center Scrubber (inline); on Mobile Portrait rendered on Row 2 below */}
        {!isMobilePortrait && (
          <div
            ref={scrubberTrackRef}
            data-testid="roll-progress-scrubber"
            onPointerDown={handleScrubberPointerDown}
            onPointerMove={handleScrubberPointerMove}
            onPointerUp={handleScrubberPointerUp}
            onPointerCancel={handleScrubberPointerUp}
            title={t.common.scrubProgress}
            className="touch-canvas op-recessed relative flex-1 min-w-[160px] h-11 rounded-xl flex items-center px-4 cursor-pointer"
          >
            <div className="relative w-full h-2.5 rounded-full bg-[#B8B4A8] overflow-visible">
              <div
                ref={scrubberFillRef}
                style={{ width: '0%' }}
                className="h-full rounded-full bg-[#FF4D00] pointer-events-none"
              />
              {playbackMode === 'song'
                ? songData.segments.map((seg) => (
                    <span
                      key={seg.itemId}
                      style={{
                        left: `${
                          songData.totalBeats > 0
                            ? (seg.startBeat / songData.totalBeats) * 100
                            : 0
                        }%`,
                      }}
                      className="absolute -top-3.5 font-mono-tech text-[9px] font-extrabold text-[#1C1C1E] pointer-events-none select-none"
                    >
                      {seg.loop.label}
                    </span>
                  ))
                : barIndices.map((bIdx) => (
                    <span
                      key={bIdx}
                      style={{ left: `${(bIdx / totalBars) * 100}%` }}
                      className="absolute -top-3.5 font-mono-tech text-[9px] font-bold text-[#6E6B63] pointer-events-none select-none"
                    >
                      {bIdx + 1}
                    </span>
                  ))}
              <div
                ref={scrubberThumbRef}
                data-testid="roll-progress-thumb"
                style={{ left: '0%' }}
                className="op-keycap absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-6 h-6 rounded-full border-2 border-[#FF4D00] pointer-events-none flex items-center justify-center"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#1C1C1E]" />
              </div>
            </div>
          </div>
        )}

        {/* Right: Tempo Fader (desktop) + Carbon Micro OLED + Save + Settings + Dancer (desktop) */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {!isMobilePortrait && (
            <div className="op-recessed flex items-center gap-2 px-3 h-11 rounded-xl">
              <TurtleIcon active={bpm <= 85} />
              <input
                data-testid="bpm-slider"
                type="range"
                min={60}
                max={140}
                value={bpm}
                onChange={(e) => {
                  const nextBpm = Number(e.target.value);
                  setBpm(nextBpm);
                  audioEngine.setBpm(nextBpm);
                }}
                className="op-fader w-20 sm:w-28"
              />
              <RabbitIcon active={bpm >= 116} />
            </div>
          )}

          <div ref={mobileBpmRef} className="relative">
            <div
              data-testid="oled-display"
              title={isMobilePortrait ? t.mobile.bpmTapHint : undefined}
              onPointerDown={(e) => {
                if (!isMobilePortrait) return;
                e.preventDefault();
                setMobileBpmOpen((prev) => !prev);
              }}
              className={`op-oled flex items-center border border-[#343438] ${
                isMobilePortrait
                  ? 'h-11 rounded-xl op-oled-keycap px-2.5 gap-1.5 cursor-pointer'
                  : 'h-11 rounded-lg px-3 gap-2.5'
              }`}
            >
              <div className="flex items-baseline gap-1">
                <span
                  data-testid="bpm-value"
                  data-tempo-feel={
                    bpm <= 85 ? 'slow' : bpm >= 116 ? 'fast' : 'medium'
                  }
                  className={`inline-block w-[3ch] text-right tabular-nums font-extrabold leading-none ${
                    isMobilePortrait ? 'text-sm' : 'text-lg'
                  }`}
                >
                  {bpm}
                </span>
                <span className="text-[9px] sm:text-[10px] text-[#9E9A8F] tracking-wider">
                  BPM
                </span>
              </div>
              {!isMobilePortrait && (
                <>
                  <span className="w-px h-5 bg-[#3A3A3E]" />
                  <span
                    data-testid="oled-meter"
                    className="text-sm font-extrabold leading-none text-[#FF4D00]"
                  >
                    {beatsPerBar}/4
                  </span>
                  <span className="w-px h-5 bg-[#3A3A3E]" />
                  <div className="flex items-baseline gap-1">
                    <span className="text-base font-extrabold leading-none text-[#F5F4F0]">
                      {keySignature}
                    </span>
                    <span className="text-[10px] text-[#FF4D00] tracking-wider">
                      MAJ
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* Mobile Portrait Floating BPM Slider Popover */}
            {isMobilePortrait && mobileBpmOpen && (
              <div
                data-testid="mobile-bpm-popover"
                className="absolute right-0 top-[52px] z-50 w-56 rounded-2xl bg-[#EAE8E3] border-2 border-[#1C1C1E] shadow-[0_12px_28px_rgba(28,28,30,0.28)] p-3 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between text-xs font-extrabold text-[#1C1C1E]">
                  <span>BPM</span>
                  <span className="op-oled px-2 py-0.5 rounded font-mono-tech text-[#FF4D00]">
                    {bpm}
                  </span>
                </div>
                <div className="op-recessed rounded-xl px-2.5 py-2 flex items-center gap-2">
                  <TurtleIcon active={bpm <= 85} />
                  <input
                    data-testid="bpm-slider"
                    type="range"
                    min={60}
                    max={140}
                    value={bpm}
                    onChange={(e) => {
                      const nextBpm = Number(e.target.value);
                      setBpm(nextBpm);
                      audioEngine.setBpm(nextBpm);
                    }}
                    className="op-fader w-full"
                  />
                  <RabbitIcon active={bpm >= 116} />
                </div>
              </div>
            )}
          </div>

          <ProjectMenuButton />
          <SettingsMenuButton />

          {!isMobilePortrait && <RiveDancer />}
        </div>
      </div>

      {/* Mobile Portrait Row 2: Full-width thumb-friendly playback scrubber */}
      {isMobilePortrait && (
        <div
          ref={scrubberTrackRef}
          data-testid="roll-progress-scrubber"
          onPointerDown={handleScrubberPointerDown}
          onPointerMove={handleScrubberPointerMove}
          onPointerUp={handleScrubberPointerUp}
          onPointerCancel={handleScrubberPointerUp}
          title={t.common.scrubProgress}
          className="touch-canvas op-recessed relative w-full h-8 rounded-lg flex items-center px-3 cursor-pointer"
        >
          <div className="relative w-full h-2 rounded-full bg-[#B8B4A8] overflow-visible">
            <div
              ref={scrubberFillRef}
              style={{ width: '0%' }}
              className="h-full rounded-full bg-[#FF4D00] pointer-events-none"
            />
            <div
              ref={scrubberThumbRef}
              data-testid="roll-progress-thumb"
              style={{ left: '0%' }}
              className="op-keycap absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-5 h-5 rounded-full border-2 border-[#FF4D00] pointer-events-none flex items-center justify-center"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#1C1C1E]" />
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
