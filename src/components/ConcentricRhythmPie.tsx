import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Plus, Trash2, Volume1, Volume2, VolumeX } from 'lucide-react';
import { audioEngine } from '../audio/audioEngine';
import { useI18n } from '../i18n/useI18n';
import {
  getPresetsByMeter,
  INSTRUMENT_CATALOG,
} from '../constants/rhythmPresets';
import {
  MAX_CONCENTRIC_RINGS,
  useProjectStore,
} from '../store/useProjectStore';
import {
  normalizeInstrumentId,
  type InstrumentId,
  type InstrumentType,
} from '../types/music';
import {
  computeConcentricRingRadii,
  computeSliceAngles,
  describeRingSectorPath,
  polarToCartesian,
} from '../utils/pieGeometry';
import { buildSongSegments } from '../utils/songTimeline';

export const TRACK_RING_COLORS: Record<InstrumentType, string> = {
  piano: '#6D3B6D',
  marimba: '#E07A2B',
  glockenspiel: '#D4A017',
  guitar: '#B5651D',
  pizzicato: '#2E7D5B',
  flute: '#1D7874',
  trumpet: '#C83E37',
  bass: '#274C77',
  drums: '#C83E37',
  percussion: '#1D7874',
  kick: '#C83E37',
  snare: '#D4A017',
  clap: '#2E7D5B',
  shaker: '#1D7874',
};

/**
 * Shared minimalist line-art vector icon paths for all 10 instruments.
 * Used both inside concentric ring 12 o'clock medallions and the instrument picker menu.
 */
function InstrumentVectorPaths({
  type,
  stroke,
}: {
  type: InstrumentType;
  stroke: string;
}) {
  const canonical = normalizeInstrumentId(type);
  return (
    <>
      {canonical === 'drums' && (
        <g stroke={stroke} strokeWidth="1.4" fill="none" strokeLinecap="round">
          <circle cx={0} cy={1} r={3.8} />
          <line x1={-4} y1={-4} x2={0} y2={0} />
          <line x1={4} y1={-4} x2={0} y2={0} />
        </g>
      )}
      {canonical === 'percussion' && (
        <g stroke={stroke} strokeWidth="1.4" fill="none" strokeLinecap="round">
          <polygon points="0,-4.2 4.2,3.4 -4.2,3.4" />
        </g>
      )}
      {canonical === 'bass' && (
        <g stroke={stroke} strokeWidth="1.4" fill="none" strokeLinecap="round">
          <path d="M-3.5 3.5 C-3.5 -2, 3.5 -2, 3.5 3.5" />
          <line x1={0} y1={-4.5} x2={0} y2={4.5} />
          <circle cx={0} cy={-4} r={1} fill={stroke} />
        </g>
      )}
      {canonical === 'piano' && (
        <g stroke={stroke} strokeWidth="1.3" fill="none">
          <rect x={-4.5} y={-3.5} width={9} height={7} rx={1} />
          <line x1={-1.5} y1={-3.5} x2={-1.5} y2={1} />
          <line x1={1.5} y1={-3.5} x2={1.5} y2={1} />
        </g>
      )}
      {canonical === 'marimba' && (
        <g stroke={stroke} strokeWidth="1.5" strokeLinecap="round">
          <line x1={-4} y1={-3.5} x2={-4} y2={3.5} />
          <line x1={-1.3} y1={-3} x2={-1.3} y2={3} />
          <line x1={1.3} y1={-2.5} x2={1.3} y2={2.5} />
          <line x1={4} y1={-2} x2={4} y2={2} />
        </g>
      )}
      {canonical === 'glockenspiel' && (
        <g stroke={stroke} strokeWidth="1.4" fill="none" strokeLinecap="round">
          <path d="M-4 -2 H4 M-3 1.5 H3" />
          <circle cx={0} cy={-4} r={1} fill={stroke} />
        </g>
      )}
      {(canonical === 'guitar' || canonical === 'pizzicato') && (
        <g stroke={stroke} strokeWidth="1.4" fill="none" strokeLinecap="round">
          <circle cx={-1} cy={1.5} r={3} />
          <line x1={1.2} y1={-0.7} x2={4.2} y2={-3.7} />
        </g>
      )}
      {canonical === 'flute' && (
        <g stroke={stroke} strokeWidth="1.4" strokeLinecap="round">
          <line x1={-4.5} y1={2.5} x2={4.5} y2={-2.5} />
          <circle cx={-1.5} cy={0.8} r={0.7} fill={stroke} />
          <circle cx={1.5} cy={-0.8} r={0.7} fill={stroke} />
        </g>
      )}
      {canonical === 'trumpet' && (
        <g stroke={stroke} strokeWidth="1.4" fill="none" strokeLinecap="round">
          <line x1={-4.5} y1={0} x2={2.5} y2={0} />
          <path d="M2.5 0 L4.5 -2.8 V2.8 Z" />
        </g>
      )}
    </>
  );
}

/**
 * Acoustic Rhythm Bay:
 * - Expandable hardware instrument picker (7 instruments: melodic + split drum parts)
 * - Supports up to 8 concentric rings & 3/4 or 4/4 meters
 * - Pure geometric #FF4D00 satellite circular rhythm keycaps (14 presets in 4/4, 7 in 3/4)
 */
export function ConcentricRhythmPie() {
  const { t } = useI18n();
  const tracks = useProjectStore((s) => s.tracks);
  const activeTrackId = useProjectStore((s) => s.activeTrackId);
  const beatsPerBar = useProjectStore((s) => s.beatsPerBar);
  const isPlaying = useProjectStore((s) => s.isPlaying);

  const setActiveTrack = useProjectStore((s) => s.setActiveTrack);
  const setTrackRhythmPreset = useProjectStore((s) => s.setTrackRhythmPreset);
  const addTrack = useProjectStore((s) => s.addTrack);
  const removeTrack = useProjectStore((s) => s.removeTrack);
  const toggleTrackMute = useProjectStore((s) => s.toggleTrackMute);
  const setTrackVolume = useProjectStore((s) => s.setTrackVolume);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [volumeOpen, setVolumeOpen] = useState(false);
  const volumeBoxRef = useRef<HTMLDivElement | null>(null);
  const trackRailRef = useRef<HTMLDivElement | null>(null);
  const railDragRef = useRef<{
    pointerId: number;
    startX: number;
    startScrollLeft: number;
    hasDragged: boolean;
  } | null>(null);
  const [loadingInstruments, setLoadingInstruments] = useState<
    ReadonlySet<InstrumentId>
  >(new Set());

  useEffect(() => {
    return audioEngine.onInstrumentLoadingChange((loading) => {
      setLoadingInstruments(loading);
    });
  }, []);

  // Close volume popover when clicking outside
  useEffect(() => {
    if (!volumeOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (volumeBoxRef.current && !volumeBoxRef.current.contains(e.target as Node)) {
        setVolumeOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [volumeOpen]);

  const activeTrack = tracks.find((t) => t.id === activeTrackId) ?? tracks[0];
  const visibleTracks = tracks;
  const activeRingIdx = visibleTracks.findIndex((t) => t.id === activeTrack?.id);

  const ringRadii = computeConcentricRingRadii(
    visibleTracks.length,
    22,
    108,
    4.5,
    activeRingIdx >= 0 ? activeRingIdx : 0,
    1.45
  );
  const meterPresets = getPresetsByMeter(beatsPerBar);

  const pieSvgRef = useRef<SVGSVGElement | null>(null);
  const playheadRef = useRef<SVGGElement | null>(null);
  const lastPlayheadRef = useRef({ totalProgress: 0, barProgress: 0 });
  const needleDragRef = useRef<{
    pointerId: number;
    lastAngleDeg: number;
    accumProgress: number;
  } | null>(null);
  const [isScrubbingNeedle, setIsScrubbingNeedle] = useState(false);
  const ringRefs = useRef<Map<string, SVGGElement>>(new Map());
  const sliceRefs = useRef<Map<string, SVGGElement>>(new Map());
  const slicePathRefs = useRef<Map<string, SVGPathElement>>(new Map());
  const [activeSlicesByTrack, setActiveSlicesByTrack] = useState<
    Record<string, { sliceIndex: number; hasNote: boolean }>
  >({});

  // GSAP elastic morph & bounce when switching rhythm preset or meter
  useEffect(() => {
    if (!activeTrack) return;
    const ringEl = ringRefs.current.get(activeTrack.id);
    if (ringEl) {
      gsap.fromTo(
        ringEl,
        { scale: 0.93, rotation: -6, svgOrigin: '0 0' },
        {
          scale: 1,
          rotation: 0,
          duration: 0.4,
          ease: 'elastic.out(1, 0.58)',
          overwrite: 'auto',
        }
      );
    }

    const ringIdx = visibleTracks.findIndex((t) => t.id === activeTrack.id);
    const radii = ringRadii[ringIdx] ?? ringRadii[0];
    const targetAngles = computeSliceAngles(activeTrack.slices, beatsPerBar);
    const equalStep = 360 / Math.max(1, targetAngles.length);

    const morphProxy = { t: 0 };
    const tween = gsap.to(morphProxy, {
      t: 1,
      duration: 0.34,
      ease: 'back.out(1.3)',
      onUpdate: () => {
        for (const item of targetAngles) {
          const pathEl = slicePathRefs.current.get(
            `${activeTrack.id}:${item.sliceIndex}`
          );
          if (!pathEl) continue;
          const fromStart = item.sliceIndex * equalStep;
          const fromEnd = (item.sliceIndex + 1) * equalStep;
          const startDeg = fromStart + (item.startDeg - fromStart) * morphProxy.t;
          const endDeg = fromEnd + (item.endDeg - fromEnd) * morphProxy.t;
          pathEl.setAttribute(
            'd',
            describeRingSectorPath(
              radii.innerRadius,
              radii.outerRadius,
              startDeg,
              endDeg,
              2.2
            )
          );
        }
      },
    });

    return () => {
      tween.kill();
    };
  }, [activeTrack?.id, activeTrack?.rhythmPresetId, beatsPerBar, visibleTracks.length]);

  useEffect(() => {
    const unsubPlayhead = audioEngine.onPlayheadUpdate((snapshot) => {
      lastPlayheadRef.current = {
        totalProgress: snapshot.totalProgress,
        barProgress: snapshot.barProgress,
      };
      if (playheadRef.current) {
        const angle = snapshot.barProgress * 360;
        playheadRef.current.setAttribute('transform', `rotate(${angle.toFixed(2)})`);
      }
    });

    const unsubBeat = audioEngine.onBeatTrigger((event) => {
      setActiveSlicesByTrack((prev) => ({
        ...prev,
        [event.trackId]: {
          sliceIndex: event.sliceIndex,
          hasNote: event.hasNote,
        },
      }));
      const sliceEl = sliceRefs.current.get(
        `${event.trackId}:${event.sliceIndex}`
      );
      if (sliceEl && !event.isRest && event.hasNote) {
        gsap.fromTo(
          sliceEl,
          { scale: 1.03, svgOrigin: '0 0' },
          {
            scale: 1,
            duration: 0.2,
            ease: 'back.out(1.8)',
            overwrite: 'auto',
          }
        );
      }
    });

    return () => {
      unsubPlayhead();
      unsubBeat();
    };
  }, []);

  useEffect(() => {
    if (!isPlaying) {
      setActiveSlicesByTrack({});
    }
  }, [isPlaying]);

  // DJ-turntable needle scrubbing: drag the black playhead arm clockwise/counter-clockwise
  const getPointerAngleDeg = (clientX: number, clientY: number): number | null => {
    const svg = pieSvgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const rad = Math.atan2(clientY - cy, clientX - cx);
    return ((rad * 180) / Math.PI + 90 + 360) % 360;
  };

  const handleNeedlePointerDown = (e: React.PointerEvent<SVGElement>) => {
    if (e.button === 1 || e.button === 2) return;
    e.preventDefault();
    e.stopPropagation();
    const angle = getPointerAngleDeg(e.clientX, e.clientY);
    if (angle === null) return;

    needleDragRef.current = {
      pointerId: e.pointerId,
      lastAngleDeg: angle,
      accumProgress: lastPlayheadRef.current.totalProgress,
    };
    setIsScrubbingNeedle(true);
  };

  useEffect(() => {
    if (!isScrubbingNeedle) return;

    const handleMove = (e: PointerEvent) => {
      const drag = needleDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      e.preventDefault();

      const angle = getPointerAngleDeg(e.clientX, e.clientY);
      if (angle === null) return;

      let deltaDeg = angle - drag.lastAngleDeg;
      if (deltaDeg > 180) deltaDeg -= 360;
      if (deltaDeg < -180) deltaDeg += 360;
      drag.lastAngleDeg = angle;

      const s = useProjectStore.getState();
      const totalBeatsInSpan =
        s.playbackMode === 'song'
          ? Math.max(1, buildSongSegments(s.timeline, s.loops).totalBeats)
          : Math.max(1, s.totalBars * s.beatsPerBar);

      // 360° full turn of the turntable needle = 1 bar (beatsPerBar beats)
      const deltaProgress = (deltaDeg / 360) * (s.beatsPerBar / totalBeatsInSpan);
      drag.accumProgress = Math.max(
        0,
        Math.min(0.9999, drag.accumProgress + deltaProgress)
      );

      audioEngine.seekProgress(drag.accumProgress, s.totalBars, s.beatsPerBar);
    };

    const handleUp = (e: PointerEvent) => {
      const drag = needleDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      needleDragRef.current = null;
      setIsScrubbingNeedle(false);
    };

    window.addEventListener('pointermove', handleMove, { passive: false });
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [isScrubbingNeedle]);

  // Minimalist major beat ticks only (3 ticks in 3/4, 4 ticks in 4/4)
  const dialTicks = Array.from({ length: beatsPerBar }, (_, i) => {
    const angle = (i / beatsPerBar) * 360;
    const p1 = polarToCartesian(112, angle);
    const p2 = polarToCartesian(119, angle);
    return { i, p1, p2 };
  });

  return (
    <section
      data-testid="concentric-rhythm-pie"
      className="touch-canvas op-recessed relative flex flex-col items-center justify-between rounded-xl p-2.5 h-full overflow-hidden"
    >
      {/* Top Bar: Add Instrument + Opened Instrument Capsules + Volume / Remove (single clean row) */}
      <div className="relative w-full flex items-center justify-between gap-2 z-20 shrink-0">
        <div className="relative shrink-0">
          <button
            type="button"
            data-testid="add-track-btn"
            data-pressed={pickerOpen ? 'true' : 'false'}
            disabled={tracks.length >= MAX_CONCENTRIC_RINGS}
            title={t.pie.addRingTitle}
            aria-label={t.pie.addRingTitle}
            onPointerDown={(e) => {
              e.preventDefault();
              setPickerOpen((open) => !open);
            }}
            className="op-keycap w-11 h-11 rounded-xl inline-flex items-center justify-center disabled:opacity-35 cursor-pointer"
          >
            <Plus
              className={`w-5 h-5 text-[#FF4D00] stroke-[2.5] transition-transform ${
                pickerOpen ? 'rotate-45' : ''
              }`}
            />
          </button>

          {/* Expandable Hardware Instrument Picker Menu (all 10 real-sample instruments) */}
          {pickerOpen && (
            <div
              data-testid="instrument-picker-menu"
              className="op-chassis absolute left-0 top-13 w-72 rounded-xl p-2.5 border border-[#B8B4A8] shadow-xl grid grid-cols-2 gap-2 z-30"
            >
              {INSTRUMENT_CATALOG.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`add-instrument-${item.id}`}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    addTrack(item.id);
                    setPickerOpen(false);
                  }}
                  className="op-keycap px-3 py-2.5 rounded-lg flex items-center gap-2 text-sm font-bold text-[#1C1C1E] cursor-pointer text-left"
                >
                  <svg
                    viewBox="-8 -8 16 16"
                    className="w-5 h-5 shrink-0"
                    aria-hidden="true"
                  >
                    <InstrumentVectorPaths type={item.id} stroke={item.color} />
                  </svg>
                  <span className="truncate">{t.instruments[item.id]}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Opened Instrument Capsules (drag-to-scroll, zero scrollbar, unified keycap height/style) */}
        <div
          ref={trackRailRef}
          data-testid="track-capsule-rail"
          onPointerDown={(e) => {
            const rail = trackRailRef.current;
            if (!rail) return;
            railDragRef.current = {
              pointerId: e.pointerId,
              startX: e.clientX,
              startScrollLeft: rail.scrollLeft,
              hasDragged: false,
            };
          }}
          onPointerMove={(e) => {
            const drag = railDragRef.current;
            const rail = trackRailRef.current;
            if (!drag || !rail || drag.pointerId !== e.pointerId) return;
            const dx = e.clientX - drag.startX;
            if (!drag.hasDragged && Math.abs(dx) > 6) {
              drag.hasDragged = true;
              try {
                rail.setPointerCapture(e.pointerId);
              } catch {
                // Ignore synthetic events
              }
            }
            if (drag.hasDragged) {
              e.preventDefault();
              rail.scrollLeft = drag.startScrollLeft - dx;
            }
          }}
          onPointerUp={(e) => {
            const drag = railDragRef.current;
            const rail = trackRailRef.current;
            if (!drag || drag.pointerId !== e.pointerId) return;
            if (drag.hasDragged) {
              try {
                rail?.releasePointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
            }
            railDragRef.current = null;
          }}
          onPointerCancel={() => {
            railDragRef.current = null;
          }}
          onWheel={(e) => {
            const rail = trackRailRef.current;
            if (!rail || rail.scrollWidth <= rail.clientWidth) return;
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              rail.scrollLeft += e.deltaY;
            }
          }}
          className="touch-canvas flex-1 min-w-0 flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 -mb-1 cursor-grab active:cursor-grabbing"
        >
          {visibleTracks.map((track) => {
            const isActive = track.id === activeTrack?.id;
            const isLoading = loadingInstruments.has(
              normalizeInstrumentId(track.instrumentType)
            );
            const ringColor = TRACK_RING_COLORS[track.instrumentType];

            return (
              <button
                key={`rail-${track.id}`}
                type="button"
                data-testid={`select-track-${track.id}`}
                data-active={isActive ? 'true' : 'false'}
                data-loading={isLoading ? 'true' : 'false'}
                onClick={(e) => {
                  if (railDragRef.current?.hasDragged) {
                    e.preventDefault();
                    return;
                  }
                  setActiveTrack(track.id);
                  setPickerOpen(false);
                  setVolumeOpen(false);
                }}
                className={`h-11 px-3 rounded-xl flex items-center gap-1.5 text-xs font-bold cursor-pointer shrink-0 transition-all ${
                  isActive
                    ? 'bg-[#1C1C1E] text-[#F5F4F0] border border-[#1C1C1E] shadow-[0_3px_0_#0A0A0B]'
                    : 'op-keycap text-[#1C1C1E]'
                } ${track.isMuted ? 'opacity-45' : ''} ${
                  isLoading ? 'ring-2 ring-[#FF4D00] animate-pulse' : ''
                }`}
              >
                <svg
                  viewBox="-8 -8 16 16"
                  className="w-5 h-5 shrink-0"
                  aria-hidden="true"
                >
                  <InstrumentVectorPaths
                    type={track.instrumentType}
                    stroke={isLoading ? '#FF4D00' : ringColor}
                  />
                </svg>
                <span>
                  {t.instruments[normalizeInstrumentId(track.instrumentType)]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Per-Loop Track Volume / Mute / Remove */}
        {activeTrack && (() => {
          const effectiveVol = activeTrack.isMuted
            ? 0
            : Math.round((activeTrack.volume ?? 1) * 100);
          return (
            <div className="flex items-center gap-2 shrink-0">
              {/* Volume & Mute Popover Trigger */}
              <div ref={volumeBoxRef} className="relative">
                <button
                  type="button"
                  data-testid={`volume-btn-${activeTrack.id}`}
                  data-pressed={volumeOpen || activeTrack.isMuted ? 'true' : 'false'}
                  title={t.pie.volumeTitle}
                  aria-label={t.pie.volumeTitle}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setPickerOpen(false);
                    setVolumeOpen((prev) => !prev);
                  }}
                  className="op-keycap h-11 px-3 rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  {effectiveVol === 0 ? (
                    <VolumeX className="w-5 h-5 text-[#FF4D00] shrink-0" />
                  ) : effectiveVol <= 55 ? (
                    <Volume1 className="w-5 h-5 text-[#1C1C1E] shrink-0" />
                  ) : (
                    <Volume2 className="w-5 h-5 text-[#1C1C1E] shrink-0" />
                  )}
                  <span
                    data-testid={`volume-value-${activeTrack.id}`}
                    className={`font-mono-tech text-xs font-extrabold min-w-[34px] text-right ${
                      effectiveVol === 0 ? 'text-[#FF4D00]' : 'text-[#1C1C1E]'
                    }`}
                  >
                    {effectiveVol === 0 ? t.common.mute : `${effectiveVol}%`}
                  </span>
                </button>

                {volumeOpen && (
                  <div
                    data-testid="track-volume-popover"
                    className="absolute right-0 top-13 z-30 w-60 rounded-2xl bg-[#EAE8E3] border-2 border-[#1C1C1E] shadow-[0_10px_28px_rgba(28,28,30,0.22)] p-3 flex flex-col gap-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#1C1C1E]">
                        {
                          t.instruments[
                            normalizeInstrumentId(activeTrack.instrumentType)
                          ]
                        }{' '}
                        {t.pie.volumeLabel}
                      </span>
                      <span className="op-oled px-2 py-0.5 rounded-md font-mono-tech text-xs font-extrabold text-[#FF4D00]">
                        {effectiveVol === 0 ? 'MUTE' : `${effectiveVol}%`}
                      </span>
                    </div>

                    <div className="op-recessed rounded-xl px-3 py-2.5 flex items-center gap-2">
                      <input
                        data-testid={`volume-slider-${activeTrack.id}`}
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={effectiveVol}
                        onChange={(e) => {
                          const pct = Number(e.target.value);
                          setTrackVolume(activeTrack.id, pct / 100);
                        }}
                        className="op-fader w-full"
                      />
                    </div>

                    <div className="grid grid-cols-5 gap-1">
                      {[25, 50, 75, 100].map((pct) => {
                        const isSelected = effectiveVol === pct;
                        return (
                          <button
                            key={pct}
                            type="button"
                            onPointerDown={(e) => {
                              e.preventDefault();
                              setTrackVolume(activeTrack.id, pct / 100);
                            }}
                            className={`h-8 rounded-lg font-mono-tech text-[11px] font-extrabold cursor-pointer transition-all ${
                              isSelected
                                ? 'bg-[#1C1C1E] text-[#FF4D00]'
                                : 'bg-[#F5F4F0] text-[#4E4C46] border border-[#CBC7BC] hover:bg-[#DCD9D0]'
                            }`}
                          >
                            {pct}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        data-testid={`mute-track-${activeTrack.id}`}
                        data-pressed={activeTrack.isMuted ? 'true' : 'false'}
                        title={
                          activeTrack.isMuted
                            ? t.common.unmute
                            : t.common.mute
                        }
                        aria-label={t.common.mute}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          toggleTrackMute(activeTrack.id);
                        }}
                        className={`h-8 rounded-lg flex items-center justify-center cursor-pointer transition-all ${
                          activeTrack.isMuted
                            ? 'bg-[#FF4D00] text-[#F5F4F0]'
                            : 'bg-[#F5F4F0] text-[#1C1C1E] border border-[#CBC7BC] hover:bg-[#DCD9D0]'
                        }`}
                      >
                        {activeTrack.isMuted ? (
                          <VolumeX className="w-4 h-4" />
                        ) : (
                          <Volume2 className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {tracks.length > 1 && (
                <button
                  type="button"
                  data-testid={`remove-track-${activeTrack.id}`}
                  title={t.pie.removeRingTitle}
                  aria-label={t.pie.removeRingTitle}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setVolumeOpen(false);
                    removeTrack(activeTrack.id);
                  }}
                  className="op-keycap w-11 h-11 rounded-xl flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-5 h-5 text-[#1C1C1E]" />
                </button>
              )}
            </div>
          );
        })()}
      </div>

      {/* Pure Geometric Concentric Pie — dynamically scales to fill available bay space */}
      <div className="flex-1 w-full min-h-0 flex items-center justify-center p-2">
        <svg
          ref={pieSvgRef}
          data-testid="rhythm-pie-svg"
          viewBox="-122 -122 244 244"
          preserveAspectRatio="xMidYMid meet"
          className="w-full h-full max-w-[96%] max-h-[96%] overflow-visible"
          role="img"
          aria-label={t.pie.pieAriaLabel}
        >
          {dialTicks.map(({ i, p1, p2 }) => (
            <line
              key={i}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke="#1C1C1E"
              strokeOpacity={0.45}
              strokeWidth={1.6}
              strokeLinecap="round"
            />
          ))}

          {visibleTracks.map((track, ringIdx) => {
            const radii = ringRadii[ringIdx] ?? ringRadii[0];
            const isActive = track.id === activeTrack?.id;
            const sliceAngles = computeSliceAngles(track.slices, beatsPerBar);
            const activeSliceState = activeSlicesByTrack[track.id];
            const ringBaseColor = TRACK_RING_COLORS[track.instrumentType];

            return (
              <g
                key={track.id}
                ref={(el) => {
                  if (el) ringRefs.current.set(track.id, el);
                  else ringRefs.current.delete(track.id);
                }}
                data-testid={`concentric-ring-${track.id}`}
                data-ring-order={track.ringOrder}
                data-active={isActive ? 'true' : 'false'}
                onPointerDown={(e) => {
                  e.preventDefault();
                  setActiveTrack(track.id);
                  setPickerOpen(false);
                  setVolumeOpen(false);
                }}
                className="cursor-pointer"
              >
                {sliceAngles.map(({ sliceIndex, slice, startDeg, endDeg }) => {
                  const path = describeRingSectorPath(
                    radii.innerRadius,
                    radii.outerRadius,
                    startDeg,
                    endDeg,
                    2.4
                  );
                  const isHighlighted =
                    isPlaying &&
                    !track.isMuted &&
                    activeSliceState?.sliceIndex === sliceIndex;
                  const isNoteLit =
                    isHighlighted &&
                    !slice.isRest &&
                    Boolean(activeSliceState?.hasNote);

                  // 2A Focus Contrast: Active ring shows signature enamel color;
                  // inactive rings stay clean warm silver-gray and flash their true color when sounding.
                  const inactiveSilver =
                    sliceIndex % 2 === 0 ? '#CECAC0' : '#C3BFB4';
                  const sliceFill = slice.isRest
                    ? '#DCD9D0'
                    : isActive || isNoteLit
                      ? ringBaseColor
                      : inactiveSilver;

                  const activeSliceOpacity =
                    sliceIndex % 2 === 0 ? 0.92 : 0.78;
                  const midRadius = (radii.innerRadius + radii.outerRadius) / 2;
                  const midDeg = (startDeg + endDeg) / 2;
                  const ledPt = isNoteLit
                    ? polarToCartesian(midRadius, midDeg)
                    : null;
                  const ledRadius = Math.max(
                    1.8,
                    Math.min(3.2, (radii.outerRadius - radii.innerRadius) * 0.2)
                  );

                  return (
                    <g
                      key={slice.id}
                      ref={(el) => {
                        const key = `${track.id}:${sliceIndex}`;
                        if (el) sliceRefs.current.set(key, el);
                        else sliceRefs.current.delete(key);
                      }}
                      data-testid={
                        isActive
                          ? `pie-slice-${sliceIndex}`
                          : `pie-slice-${track.id}-${sliceIndex}`
                      }
                      data-rest={slice.isRest ? 'true' : 'false'}
                      data-active={isHighlighted ? 'true' : 'false'}
                      data-note-lit={isNoteLit ? 'true' : 'false'}
                    >
                      <path
                        ref={(el) => {
                          const key = `${track.id}:${sliceIndex}`;
                          if (el) slicePathRefs.current.set(key, el);
                          else slicePathRefs.current.delete(key);
                        }}
                        d={path}
                        fill={sliceFill}
                        fillOpacity={
                          track.isMuted
                            ? 0.25
                            : slice.isRest
                              ? 0.55
                              : isNoteLit
                                ? 1
                                : isHighlighted
                                  ? isActive
                                    ? 0.96
                                    : 0.95
                                  : isActive
                                    ? activeSliceOpacity
                                    : 0.85
                        }
                        style={
                          isNoteLit
                            ? { filter: 'brightness(1.2) saturate(1.12)' }
                            : undefined
                        }
                        stroke={slice.isRest ? '#9E9A8F' : '#EAE8E3'}
                        strokeWidth={1.6}
                        strokeDasharray={slice.isRest ? '4 3' : undefined}
                      />
                      {ledPt && (
                        <circle
                          cx={ledPt.x}
                          cy={ledPt.y}
                          r={ledRadius}
                          fill="#FFFFFF"
                          fillOpacity={0.94}
                          className="pointer-events-none"
                        />
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* Minimalist Matte Center Hub */}
          <circle cx={0} cy={0} r={14} fill="#E6E3DB" />

          <g
            ref={playheadRef}
            data-testid="pie-playhead"
            transform="rotate(0)"
            className="pointer-events-none"
          >
            {/* Generous invisible DJ-turntable grab hit zone along the needle arm & tip */}
            <line
              data-testid="pie-playhead-handle"
              x1={0}
              y1={-14}
              x2={0}
              y2={-114}
              stroke="transparent"
              strokeWidth={18}
              strokeLinecap="round"
              onPointerDown={handleNeedlePointerDown}
              className={`pointer-events-auto ${
                isScrubbingNeedle ? 'cursor-grabbing' : 'cursor-grab'
              }`}
            />
            <circle
              cx={0}
              cy={-110}
              r={13}
              fill="transparent"
              onPointerDown={handleNeedlePointerDown}
              className={`pointer-events-auto ${
                isScrubbingNeedle ? 'cursor-grabbing' : 'cursor-grab'
              }`}
            />
            <line
              x1={0}
              y1={0}
              x2={0}
              y2={-110}
              stroke="#1C1C1E"
              strokeWidth={isScrubbingNeedle ? 3 : 2.4}
              strokeLinecap="round"
            />
            <circle
              cx={0}
              cy={-110}
              r={isScrubbingNeedle ? 4.8 : 3.5}
              fill="#FF4D00"
            />
            <circle cx={0} cy={0} r={4.2} fill="#1C1C1E" />
            <circle cx={0} cy={0} r={1.8} fill="#FF4D00" />
          </g>
        </svg>
      </div>

      {/* Satellite Circular Rhythm Keycaps (tablet-sized 48x48px keycaps, ZERO text) */}
      <div
        data-testid="satellite-rhythm-bank"
        className="w-full grid grid-cols-7 gap-2 justify-items-center pb-1.5 pt-1 shrink-0 max-w-[420px]"
      >
        {meterPresets.map((preset) => {
          const isSelected = activeTrack?.rhythmPresetId === preset.id;
          const miniAngles = computeSliceAngles(preset.slices, beatsPerBar);

          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`preset-card-${preset.id}`}
              data-pressed={isSelected ? 'true' : 'false'}
              aria-label={preset.name}
              title={`${preset.name} ${preset.description}`}
              onPointerDown={(e) => {
                e.preventDefault();
                if (activeTrack) {
                  setTrackRhythmPreset(activeTrack.id, preset.id);
                }
              }}
              className={`op-keycap w-12 h-12 rounded-full flex items-center justify-center cursor-pointer shrink-0 ${
                isSelected ? 'ring-2 ring-[#FF4D00]' : ''
              }`}
            >
              <svg
                viewBox="-24 -24 48 48"
                className="w-8 h-8 pointer-events-none"
                aria-hidden="true"
              >
                {miniAngles.map(({ slice, startDeg, endDeg }) => (
                  <path
                    key={slice.id}
                    d={describeRingSectorPath(4.5, 20, startDeg, endDeg, 3.5)}
                    fill={slice.isRest ? '#DCD9D0' : '#FF4D00'}
                    fillOpacity={slice.isRest ? 0.65 : isSelected ? 1 : 0.82}
                    stroke={slice.isRest ? '#9E9A8F' : '#F5F4F0'}
                    strokeWidth={1.1}
                    strokeDasharray={slice.isRest ? '2 2' : undefined}
                  />
                ))}
              </svg>
            </button>
          );
        })}
      </div>
    </section>
  );
}
