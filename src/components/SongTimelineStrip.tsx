import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Link2,
  Plus,
  Trash2,
  Unlink,
} from 'lucide-react';
import { audioEngine } from '../audio/audioEngine';
import { getInstrumentMeta } from '../constants/rhythmPresets';
import { useI18n } from '../i18n/useI18n';
import { useProjectStore } from '../store/useProjectStore';
import {
  buildSongSegments,
  countLoopReferences,
  getNextLoopLabel,
} from '../utils/songTimeline';

/**
 * Single-Track Song Timeline Strip (Pattern Chain Arranger):
 * - Positioned directly under TopControlBar, expanded by default with a collapse toggle.
 * - Switches between LOOP (single active pattern) and SONG (full concatenated timeline).
 * - Supports linked Loop references (A-B-A), one-click "獨立為新段落" (fork/unlink),
 *   reordering via buttons or horizontal drag, and "+ 新增空白 / 插入現有段落".
 */
export function SongTimelineStrip() {
  const { t } = useI18n();
  const playbackMode = useProjectStore((s) => s.playbackMode);
  const isTimelineExpanded = useProjectStore((s) => s.isTimelineExpanded);
  const loops = useProjectStore((s) => s.loops);
  const loopOrder = useProjectStore((s) => s.loopOrder);
  const timeline = useProjectStore((s) => s.timeline);
  const activeTimelineItemId = useProjectStore((s) => s.activeTimelineItemId);
  const isPlaying = useProjectStore((s) => s.isPlaying);

  const setPlaybackMode = useProjectStore((s) => s.setPlaybackMode);
  const setTimelineExpanded = useProjectStore((s) => s.setTimelineExpanded);
  const selectTimelineItem = useProjectStore((s) => s.selectTimelineItem);
  const addNewEmptyLoopToTimeline = useProjectStore(
    (s) => s.addNewEmptyLoopToTimeline
  );
  const appendExistingLoopToTimeline = useProjectStore(
    (s) => s.appendExistingLoopToTimeline
  );
  const duplicateTimelineItemLinked = useProjectStore(
    (s) => s.duplicateTimelineItemLinked
  );
  const forkTimelineItemToNewLoop = useProjectStore(
    (s) => s.forkTimelineItemToNewLoop
  );
  const moveTimelineItem = useProjectStore((s) => s.moveTimelineItem);
  const removeTimelineItem = useProjectStore((s) => s.removeTimelineItem);

  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [playingItemId, setPlayingItemId] = useState<string | null>(null);
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    itemId: string;
    x: number;
    y: number;
  } | null>(null);
  const addBtnRef = useRef<HTMLDivElement | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const itemProgressRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const { segments, totalBars: totalSongBars } = useMemo(
    () => buildSongSegments(timeline, loops),
    [timeline, loops]
  );

  const refCounts = useMemo(() => countLoopReferences(timeline), [timeline]);

  const contextItemIdx = contextMenu
    ? timeline.findIndex((i) => i.id === contextMenu.itemId)
    : -1;
  const contextItem = contextItemIdx >= 0 ? timeline[contextItemIdx] : null;
  const contextLoop = contextItem ? loops[contextItem.loopId] : undefined;
  const contextRefCount = contextItem ? refCounts[contextItem.loopId] ?? 1 : 1;

  const nextEmptyLabel = useMemo(() => {
    const labels = loopOrder
      .map((id) => loops[id]?.label)
      .filter((l): l is string => Boolean(l));
    return getNextLoopLabel(labels);
  }, [loopOrder, loops]);

  // Track currently playing timeline block & smooth progress bar via Tone.Draw
  useEffect(() => {
    return audioEngine.onPlayheadUpdate((snapshot) => {
      const state = useProjectStore.getState();
      if (!state.isPlaying || state.playbackMode !== 'song') {
        setPlayingItemId(null);
        return;
      }
      const currentId = snapshot.activeTimelineItemId ?? null;
      setPlayingItemId((prev) => (prev === currentId ? prev : currentId));

      if (currentId) {
        const bar = itemProgressRefs.current[currentId];
        if (bar) {
          const pct = `${((snapshot.loopProgress ?? 0) * 100).toFixed(2)}%`;
          bar.style.width = pct;
        }
      }
    });
  }, []);

  useEffect(() => {
    if (!isPlaying || playbackMode !== 'song') {
      setPlayingItemId(null);
      for (const el of Object.values(itemProgressRefs.current)) {
        if (el) el.style.width = '0%';
      }
    }
  }, [isPlaying, playbackMode]);

  // Close "+ Add" popover when clicking outside
  useEffect(() => {
    if (!addMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (addBtnRef.current && !addBtnRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [addMenuOpen]);

  // Close long-press floating Loop action bar when tapping outside
  useEffect(() => {
    if (!contextMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        contextMenuRef.current &&
        !contextMenuRef.current.contains(e.target as Node)
      ) {
        setContextMenu(null);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [contextMenu]);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const openContextMenuForElement = (itemId: string, el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const menuHalfW = 152;
    const clampedX = Math.max(
      menuHalfW + 8,
      Math.min(window.innerWidth - menuHalfW - 8, centerX)
    );
    setContextMenu({
      itemId,
      x: clampedX,
      y: rect.bottom + 8,
    });
  };

  // Pointer drag-to-reorder + 400ms Long-Press to open floating Loop action popover
  const dragStateRef = useRef<{
    itemId: string;
    startX: number;
    hasDragged: boolean;
  } | null>(null);

  const handleBlockPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    itemId: string
  ) => {
    if (e.button === 2) return;
    e.preventDefault();
    selectTimelineItem(itemId);
    const el = e.currentTarget;

    clearLongPressTimer();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      dragStateRef.current = null;
      setDraggingItemId(null);
      openContextMenuForElement(itemId, el);
    }, 400);

    dragStateRef.current = {
      itemId,
      startX: e.clientX,
      hasDragged: false,
    };
  };

  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag) return;
      if (!drag.hasDragged && Math.abs(e.clientX - drag.startX) < 12) return;
      clearLongPressTimer();
      drag.hasDragged = true;
      setDraggingItemId(drag.itemId);

      // Check which timeline item element pointer is over
      const targetEl = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest<HTMLElement>('[data-timeline-slot-index]');
      if (!targetEl) return;
      const targetIdx = Number(targetEl.dataset.timelineSlotIndex);
      if (!Number.isFinite(targetIdx)) return;

      const currentTimeline = useProjectStore.getState().timeline;
      const currentIdx = currentTimeline.findIndex((i) => i.id === drag.itemId);
      if (currentIdx >= 0 && currentIdx !== targetIdx) {
        moveTimelineItem(drag.itemId, targetIdx);
      }
    };

    const handleUp = () => {
      clearLongPressTimer();
      if (!dragStateRef.current) return;
      dragStateRef.current = null;
      setDraggingItemId(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      clearLongPressTimer();
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [moveTimelineItem]);

  return (
    <section
      data-testid="song-timeline-strip"
      data-expanded={isTimelineExpanded ? 'true' : 'false'}
      className="op-chassis border-b border-[#CBC7BC] px-3 py-1.5 shrink-0 select-none"
    >
      {!isTimelineExpanded ? (
        /* Collapsed Slim Status Bar */
        <div className="flex items-center justify-between gap-3 h-9">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* LOOP | SONG Springy Slider Switch */}
            <div
              data-testid="playback-mode-switch"
              className="op-recessed p-0.5 rounded-lg shrink-0"
            >
              <div className="relative grid grid-cols-2 items-center">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-1/2 rounded-md bg-[#1C1C1E] shadow-sm"
                  style={{
                    transform:
                      playbackMode === 'song'
                        ? 'translateX(100%)'
                        : 'translateX(0%)',
                    transition:
                      'transform 420ms cubic-bezier(0.34, 1.48, 0.64, 1)',
                  }}
                />
                {(['loop', 'song'] as const).map((mode) => {
                  const isActive = playbackMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      data-testid={`playback-mode-${mode}`}
                      data-active={isActive ? 'true' : 'false'}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        setPlaybackMode(mode);
                      }}
                      className={`relative z-10 h-7 px-2.5 rounded-md font-mono-tech text-[11px] font-extrabold tracking-wider cursor-pointer transition-colors duration-200 ${
                        isActive
                          ? 'text-[#FF4D00]'
                          : 'text-[#6E6B63] hover:text-[#1C1C1E]'
                      }`}
                    >
                      {mode === 'loop' ? 'LOOP' : 'SONG'}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mini sequence preview chips */}
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {segments.map((seg) => {
                const isSelected = seg.itemId === activeTimelineItemId;
                const isNowPlaying =
                  isPlaying &&
                  playbackMode === 'song' &&
                  playingItemId === seg.itemId;
                return (
                  <button
                    key={seg.itemId}
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      selectTimelineItem(seg.itemId);
                    }}
                    className={`h-6 px-2 rounded-md font-mono-tech text-[11px] font-extrabold flex items-center gap-1 cursor-pointer shrink-0 transition-all ${
                      isSelected
                        ? 'bg-[#1C1C1E] text-[#F5F4F0] shadow-xs'
                        : 'bg-[#F5F4F0] text-[#4E4C46] border border-[#CBC7BC] hover:bg-[#EAE8E3]'
                    } ${isNowPlaying ? 'ring-1 ring-[#FF4D00]' : ''}`}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: seg.loop.color }}
                    />
                    {seg.loop.label}
                  </button>
                );
              })}
            </div>

            <span className="font-mono-tech text-[11px] font-bold text-[#6E6B63] shrink-0 hidden sm:inline">
              {t.timeline.segmentsCount(segments.length, totalSongBars)}
            </span>
          </div>

          <button
            type="button"
            data-testid="timeline-collapse-btn"
            aria-label={t.timeline.expand}
            onPointerDown={(e) => {
              e.preventDefault();
              setTimelineExpanded(true);
            }}
            className="op-keycap h-8 px-3 rounded-lg flex items-center gap-1.5 text-xs font-bold text-[#1C1C1E] cursor-pointer shrink-0"
          >
            <span>{t.timeline.expand}</span>
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>
      ) : (
        /* Expanded Single-Track Song Arranger */
        <div className="flex items-center gap-2.5 min-h-[68px]">
          {/* Left Rail: LOOP / SONG Springy Slider Switch + Summary */}
          <div className="flex flex-col gap-1 shrink-0">
            <div
              data-testid="playback-mode-switch"
              className="op-recessed p-1 rounded-xl"
            >
              <div className="relative grid grid-cols-2 items-center">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-1/2 rounded-lg bg-[#1C1C1E] shadow-sm"
                  style={{
                    transform:
                      playbackMode === 'song'
                        ? 'translateX(100%)'
                        : 'translateX(0%)',
                    transition:
                      'transform 420ms cubic-bezier(0.34, 1.48, 0.64, 1)',
                  }}
                />
                {(['loop', 'song'] as const).map((mode) => {
                  const isActive = playbackMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      data-testid={`playback-mode-${mode}`}
                      data-active={isActive ? 'true' : 'false'}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        setPlaybackMode(mode);
                      }}
                      className={`relative z-10 h-8 px-2.5 rounded-lg font-mono-tech text-[11px] font-extrabold tracking-wide cursor-pointer transition-colors duration-200 ${
                        isActive
                          ? 'text-[#FF4D00]'
                          : 'text-[#6E6B63] hover:text-[#1C1C1E]'
                      }`}
                    >
                      {mode === 'loop' ? 'LOOP' : 'SONG'}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex items-center justify-between px-1">
              <span className="font-mono-tech text-[10px] font-bold text-[#6E6B63]">
                {t.timeline.segmentsCount(segments.length, totalSongBars)}
              </span>
            </div>
          </div>

          {/* Center: Single-Track Horizontal Loop Blocks + Add Button */}
          <div className="op-recessed flex-1 min-w-0 rounded-xl px-2 py-1.5 flex items-center gap-2">
            <div
              data-testid="song-timeline-track"
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-1 py-0.5"
            >
              {segments.map((seg, idx) => {
                const isSelected = seg.itemId === activeTimelineItemId;
                const isNowPlaying =
                  isPlaying &&
                  playbackMode === 'song' &&
                  playingItemId === seg.itemId;
                const linkCount = refCounts[seg.loopId] ?? 1;
                const widthPx = Math.max(
                  106,
                  Math.min(230, seg.durationBeats * 14)
                );

                return (
                  <button
                    key={seg.itemId}
                    type="button"
                    data-testid={`timeline-item-${seg.itemId}`}
                    data-loop-label={seg.loop.label}
                    data-selected={isSelected ? 'true' : 'false'}
                    data-timeline-slot-index={idx}
                    onPointerDown={(e) => handleBlockPointerDown(e, seg.itemId)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      clearLongPressTimer();
                      selectTimelineItem(seg.itemId);
                      openContextMenuForElement(seg.itemId, e.currentTarget);
                    }}
                    style={{ width: `${widthPx}px` }}
                    className={`touch-canvas relative h-[52px] rounded-xl px-2.5 py-1.5 flex flex-col justify-between text-left shrink-0 cursor-grab active:cursor-grabbing transition-all overflow-hidden ${
                      isSelected
                        ? 'bg-[#1C1C1E] text-[#F5F4F0] border border-[#1C1C1E] shadow-[0_2px_0_#0A0A0B]'
                        : 'bg-[#F5F4F0] text-[#1C1C1E] border border-[#C8C3B6] shadow-[0_2px_0_#C8C3B6] hover:bg-[#FAF9F6]'
                    } ${draggingItemId === seg.itemId ? 'opacity-70 scale-[0.98]' : ''}`}
                  >
                    {/* Row 1: Letter badge + linked count + instrument dots */}
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          style={{ backgroundColor: seg.loop.color }}
                          className="w-5 h-5 rounded-md text-[#F5F4F0] font-mono-tech text-xs font-extrabold flex items-center justify-center shadow-xs"
                        >
                          {seg.loop.label}
                        </span>
                        {linkCount > 1 && (
                          <span
                            title={t.timeline.linkedHint}
                            className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded font-mono-tech text-[9px] font-bold ${
                              isSelected
                                ? 'bg-[#343438] text-[#D8D5CD]'
                                : 'bg-[#DCD9D0] text-[#4E4C46]'
                            }`}
                          >
                            <Link2 className="w-2.5 h-2.5" />×{linkCount}
                          </span>
                        )}
                      </div>

                      {/* Mini instrument color dots */}
                      <div className="flex items-center gap-0.5">
                        {seg.loop.tracks.slice(0, 5).map((t) => {
                          const meta = getInstrumentMeta(t.instrumentType);
                          return (
                            <span
                              key={t.id}
                              style={{ backgroundColor: meta.color }}
                              className={`w-2 h-2 rounded-full ${
                                t.isMuted ? 'opacity-30' : 'opacity-95'
                              }`}
                            />
                          );
                        })}
                        {seg.loop.tracks.length > 5 && (
                          <span
                            className={`font-mono-tech text-[9px] font-bold ${
                              isSelected ? 'text-[#B8B4A8]' : 'text-[#6E6B63]'
                            }`}
                          >
                            +{seg.loop.tracks.length - 5}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Row 2: Bars, Meter, Key */}
                    <div
                      className={`flex items-center justify-between font-mono-tech text-[10px] font-bold ${
                        isSelected ? 'text-[#D0CCC2]' : 'text-[#6E6B63]'
                      }`}
                    >
                      <span>{t.timeline.barsShort(seg.loop.totalBars)}</span>
                      <span>
                        {seg.loop.beatsPerBar}/4 · {seg.loop.keySignature}
                      </span>
                    </div>

                    {/* Live playback progress bar inside playing block */}
                    <div
                      ref={(el) => {
                        itemProgressRefs.current[seg.itemId] = el;
                      }}
                      style={{ width: '0%' }}
                      className={`absolute bottom-0 left-0 h-1 bg-[#FF4D00] pointer-events-none transition-opacity ${
                        isNowPlaying ? 'opacity-100' : 'opacity-0'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {/* "+" Add Loop Block button & popover (outside overflow-x-auto so never clipped) */}
            <div ref={addBtnRef} className="relative shrink-0">
              <button
                type="button"
                data-testid="timeline-add-btn"
                aria-label={t.timeline.addBlockTitle}
                title={t.timeline.addBlockTitle}
                onPointerDown={(e) => {
                  e.preventDefault();
                  setAddMenuOpen((prev) => !prev);
                }}
                className="op-keycap h-[52px] w-11 rounded-lg flex flex-col items-center justify-center gap-0.5 text-[#FF4D00] cursor-pointer"
              >
                <Plus className="w-5 h-5 stroke-[2.5]" />
              </button>

              {addMenuOpen && (
                <div
                  data-testid="timeline-add-menu"
                  className="absolute right-0 top-[58px] z-50 w-60 rounded-xl bg-[#F5F4F0] border-2 border-[#1C1C1E] shadow-[0_8px_24px_rgba(28,28,30,0.22)] p-2 flex flex-col gap-1.5"
                >
                  <button
                    type="button"
                    data-testid="timeline-add-empty-btn"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      addNewEmptyLoopToTimeline();
                      setAddMenuOpen(false);
                    }}
                    className="w-full h-10 px-3 rounded-lg bg-[#FF4D00] text-[#F5F4F0] font-bold text-xs flex items-center justify-between cursor-pointer hover:brightness-105"
                  >
                    <span className="flex items-center gap-1.5">
                      <Plus className="w-4 h-4 stroke-[2.5]" />
                      {t.timeline.addEmptyLoop}
                    </span>
                    <span className="font-mono-tech px-1.5 py-0.5 rounded bg-[#1C1C1E]/20 text-[11px]">
                      {nextEmptyLabel}
                    </span>
                  </button>

                  <div className="px-1 pt-1 font-mono-tech text-[10px] font-bold text-[#7A776E] tracking-wider">
                    {t.timeline.insertExistingHeader}
                  </div>

                  <div className="flex flex-col gap-1 max-h-48 overflow-y-auto">
                    {loopOrder.map((loopId) => {
                      const lp = loops[loopId];
                      if (!lp) return null;
                      return (
                        <button
                          key={loopId}
                          type="button"
                          data-testid={`timeline-insert-loop-${lp.label}`}
                          onPointerDown={(e) => {
                            e.preventDefault();
                            appendExistingLoopToTimeline(loopId);
                            setAddMenuOpen(false);
                          }}
                          className="w-full h-9 px-2.5 rounded-lg bg-[#EAE8E3] hover:bg-[#DCD9D0] text-[#1C1C1E] flex items-center justify-between cursor-pointer transition-colors"
                        >
                          <span className="flex items-center gap-2">
                            <span
                              style={{ backgroundColor: lp.color }}
                              className="w-5 h-5 rounded text-[#F5F4F0] font-mono-tech text-[11px] font-extrabold flex items-center justify-center"
                            >
                              {lp.label}
                            </span>
                            <span className="text-xs font-bold">
                              {t.timeline.segmentLabel(lp.label)}
                            </span>
                          </span>
                          <span className="font-mono-tech text-[10px] font-bold text-[#6E6B63]">
                            {t.timeline.barsShort(lp.totalBars)} ·{' '}
                            {lp.beatsPerBar}/4 · {lp.keySignature}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Rail: Always-visible Collapse Button (Context Actions moved to Long-Press / Right-Click Popover) */}
          <button
            type="button"
            data-testid="timeline-collapse-btn"
            aria-label={t.timeline.collapse}
            title={t.timeline.collapse}
            onPointerDown={(e) => {
              e.preventDefault();
              setContextMenu(null);
              setTimelineExpanded(false);
            }}
            className="op-keycap w-9 h-11 rounded-xl flex items-center justify-center text-[#1C1C1E] cursor-pointer shrink-0"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Long-Press / Right-Click Floating Carbon Action Popover for Loop Blocks */}
      {contextMenu && contextItem && contextLoop && (
        <div
          ref={contextMenuRef}
          data-testid="timeline-action-bar"
          style={{
            left: `${contextMenu.x}px`,
            top: `${contextMenu.y}px`,
          }}
          className="fixed z-50 -translate-x-1/2 bg-[#1C1C1E] text-[#F5F4F0] rounded-2xl px-2 py-1.5 flex items-center gap-1 border-2 border-[#3E3E44] shadow-[0_14px_34px_rgba(28,28,30,0.42)]"
        >
          <span
            style={{ backgroundColor: contextLoop.color }}
            className="w-7 h-7 rounded-lg font-mono-tech text-xs font-extrabold flex items-center justify-center mx-0.5 shrink-0"
          >
            {contextLoop.label}
          </span>

          <button
            type="button"
            data-testid="timeline-move-left-btn"
            aria-label={t.timeline.moveLeft}
            title={t.timeline.moveLeft}
            disabled={contextItemIdx <= 0}
            onPointerDown={(e) => {
              e.preventDefault();
              if (contextItemIdx > 0) {
                moveTimelineItem(contextItem.id, contextItemIdx - 1);
              }
            }}
            className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-[#343438] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            data-testid="timeline-move-right-btn"
            aria-label={t.timeline.moveRight}
            title={t.timeline.moveRight}
            disabled={contextItemIdx >= timeline.length - 1}
            onPointerDown={(e) => {
              e.preventDefault();
              if (contextItemIdx < timeline.length - 1) {
                moveTimelineItem(contextItem.id, contextItemIdx + 1);
              }
            }}
            className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-[#343438] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            data-testid="timeline-duplicate-btn"
            aria-label={t.timeline.duplicateTitle}
            title={t.timeline.duplicateTitle}
            onPointerDown={(e) => {
              e.preventDefault();
              duplicateTimelineItemLinked(contextItem.id);
              setContextMenu(null);
            }}
            className="h-10 px-2.5 rounded-xl flex items-center gap-1 text-xs font-bold hover:bg-[#343438] cursor-pointer"
          >
            <Copy className="w-4 h-4 text-[#FF4D00]" />
            <span>{t.timeline.duplicate}</span>
          </button>

          <button
            type="button"
            data-testid="timeline-fork-btn"
            aria-label={t.timeline.fork}
            title={
              contextRefCount > 1
                ? t.timeline.forkTitleLinked
                : t.timeline.forkTitleSolo
            }
            disabled={contextRefCount <= 1}
            onPointerDown={(e) => {
              e.preventDefault();
              if (contextRefCount > 1) {
                forkTimelineItemToNewLoop(contextItem.id);
                setContextMenu(null);
              }
            }}
            className="h-10 px-2.5 rounded-xl flex items-center gap-1 text-xs font-bold hover:bg-[#343438] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
          >
            <Unlink className="w-4 h-4 text-[#D89C14]" />
            <span>{t.timeline.fork}</span>
          </button>

          <button
            type="button"
            data-testid="timeline-remove-btn"
            aria-label={t.timeline.removeSegment}
            title={t.timeline.removeSegment}
            disabled={timeline.length <= 1}
            onPointerDown={(e) => {
              e.preventDefault();
              if (timeline.length > 1) {
                removeTimelineItem(contextItem.id);
                setContextMenu(null);
              }
            }}
            className="w-10 h-10 rounded-xl flex items-center justify-center text-[#F5F4F0] hover:bg-[#C9413A] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      )}
    </section>
  );
}
