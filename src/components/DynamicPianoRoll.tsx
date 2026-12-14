import { useEffect, useMemo, useRef, useState } from 'react';
import { Layers, X } from 'lucide-react';
import { audioEngine } from '../audio/audioEngine';
import { isScaleDegreeInInstrumentRange } from '../audio/SampleManager';
import { useMobilePortrait } from '../hooks/useMobilePortrait';
import { useI18n } from '../i18n/useI18n';
import {
  DRUM_INSTRUMENTS,
  getInstrumentMeta,
  SCALE_DEGREES,
} from '../constants/rhythmPresets';
import { useProjectStore } from '../store/useProjectStore';
import {
  isPercussionType,
  normalizeInstrumentId,
  type BeatsPerBar,
  type KeySignature,
  type TotalBars,
} from '../types/music';
import {
  calculateSliceColumnWidths,
  computeNoteDurationBeats,
  getSliceStartBeats,
} from '../utils/musicTheory';
import { TRACK_RING_COLORS } from './ConcentricRhythmPie';
import {
  PixiRollEngine,
  type GhostNoteRenderItem,
} from './roll/PixiRollEngine';

interface DragSession {
  mode: 'move' | 'resize';
  noteId: string;
  barIndex: number;
  sliceIndex: number;
  grabSlotOffset: number; // slot offset from note start when grabbing body of a stretched note
  lastDegree: number;
  lastSpan: number;
  isChord: boolean;
  hasMoved: boolean;
  createdOnThisDown?: boolean;
}

interface CanvasPanSession {
  type: 'mouse' | 'touch';
  pointerId?: number;
  startX: number;
  startY: number;
  startScrollLeft: number;
  startScrollTop: number;
}

interface AxisScrollDrag {
  startClient: number;
  startScroll: number;
  maxScroll: number;
  maxThumbTravel: number;
}

const METER_OPTIONS: BeatsPerBar[] = [3, 4];
const KEY_OPTIONS: KeySignature[] = ['C', 'F', 'G'];
const BAR_OPTIONS: TotalBars[] = [1, 2, 4, 8];
const MELODIC_ROW_HEIGHT_PX = 56;

/**
 * Sequencer Piano Roll Bay:
 * - 32+1 degrees (33 diatonic rows) with synced 1:1 proportional vertical hardware scrollbar
 * - 1 / 2 / 4 / 8 bars with persistent 1:1 proportional horizontal hardware scrollbar
 * - Clear machined key-well rhythm slot boundaries for cursor-less tablet use
 * - Polyphonic vertical columns & 2D block dragging
 */
export function DynamicPianoRoll() {
  const { t } = useI18n();
  const isMobilePortrait = useMobilePortrait();
  const tracks = useProjectStore((s) => s.tracks);
  const activeTrackId = useProjectStore((s) => s.activeTrackId);
  const setActiveTrack = useProjectStore((s) => s.setActiveTrack);
  const beatsPerBar = useProjectStore((s) => s.beatsPerBar);
  const totalBars = useProjectStore((s) => s.totalBars);
  const keySignature = useProjectStore((s) => s.keySignature);
  const isPlaying = useProjectStore((s) => s.isPlaying);

  const setBeatsPerBar = useProjectStore((s) => s.setBeatsPerBar);
  const setKeySignature = useProjectStore((s) => s.setKeySignature);
  const setTotalBars = useProjectStore((s) => s.setTotalBars);
  const upsertNote = useProjectStore((s) => s.upsertNote);
  const moveNote = useProjectStore((s) => s.moveNote);
  const resizeNote = useProjectStore((s) => s.resizeNote);
  const toggleNoteChord = useProjectStore((s) => s.toggleNoteChord);
  const removeNote = useProjectStore((s) => s.removeNote);

  const activeTrack = tracks.find((t) => t.id === activeTrackId) ?? tracks[0];
  const isPercussion = activeTrack
    ? isPercussionType(activeTrack.instrumentType)
    : false;

  const rows = useMemo(() => {
    if (!activeTrack) return [];
    const meta = getInstrumentMeta(activeTrack.instrumentType);
    if (isPercussionType(activeTrack.instrumentType)) {
      const percussionRows = meta.percussionRows ?? DRUM_INSTRUMENTS;
      return [...percussionRows].reverse().map((d) => ({
        degree: d.degree,
        label: d.label,
        color: d.color,
        edgeColor: d.edgeColor,
        isDisabled: false,
      }));
    }
    return [...SCALE_DEGREES].reverse().map((s) => ({
      degree: s.degree,
      label: s.solfege,
      color: s.color,
      edgeColor: s.edgeColor,
      isDisabled: !isScaleDegreeInInstrumentRange(
        activeTrack.instrumentType,
        keySignature,
        s.degree
      ),
    }));
  }, [activeTrack, keySignature]);

  const disabledRowIndices = useMemo(() => {
    const indices: number[] = [];
    rows.forEach((r, idx) => {
      if (r.isDisabled) indices.push(idx);
    });
    return indices;
  }, [rows]);

  const isMelodicScrollable = !isPercussion && rows.length > 8;
  const stageHeightStyle = isMelodicScrollable
    ? `${rows.length * MELODIC_ROW_HEIGHT_PX}px`
    : '100%';
  const stageWidthPercent = totalBars > 2 ? (totalBars / 2) * 100 : 100;

  const ghostNotes = useMemo<GhostNoteRenderItem[]>(() => {
    if (!activeTrack) return [];
    const items: GhostNoteRenderItem[] = [];
    for (const track of tracks) {
      if (track.id === activeTrack.id || track.isMuted) continue;
      const startBeats = getSliceStartBeats(track.slices);
      const color = TRACK_RING_COLORS[track.instrumentType];
      for (const note of track.notes) {
        if (note.barIndex < 0 || note.barIndex >= totalBars) continue;
        const slice = track.slices[note.sliceIndex];
        if (!slice || slice.isRest) continue;
        const durBeats = computeNoteDurationBeats(
          track.slices,
          totalBars,
          note.barIndex,
          note.sliceIndex,
          note.spanSlices ?? 1
        );
        items.push({
          trackId: track.id,
          barIndex: note.barIndex,
          sliceIndex: note.sliceIndex,
          startBeatRatio: (startBeats[note.sliceIndex] ?? 0) / beatsPerBar,
          durationRatio: durBeats / beatsPerBar,
          scaleDegree: note.scaleDegree,
          color,
        });
      }
    }
    return items;
  }, [tracks, activeTrack, totalBars, beatsPerBar]);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pitchLabelsRef = useRef<HTMLDivElement | null>(null);
  const hTrackRef = useRef<HTMLDivElement | null>(null);
  const hThumbRef = useRef<HTMLDivElement | null>(null);
  const vTrackRef = useRef<HTMLDivElement | null>(null);
  const isAutoScrollingRef = useRef(false);
  const autoScrollFloatRef = useRef<number | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const overlayGridRef = useRef<HTMLDivElement | null>(null);
  const domPlayheadRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<PixiRollEngine | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  const hScrollDragRef = useRef<AxisScrollDrag | null>(null);
  const vScrollDragRef = useRef<AxisScrollDrag | null>(null);
  const panRef = useRef<CanvasPanSession | null>(null);
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(
    new Map()
  );
  const suppressTouchUntilZeroRef = useRef(false);
  const hasCenteredBottomRef = useRef(false);

  const [isPanningCanvas, setIsPanningCanvas] = useState(false);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [isDraggingNote, setIsDraggingNote] = useState(false);
  const [resizingDurationBeats, setResizingDurationBeats] = useState<number | null>(
    null
  );
  const [hMetrics, setHMetrics] = useState({ thumbPct: 100, offsetPct: 0 });
  const [vMetrics, setVMetrics] = useState({ thumbPct: 100, offsetPct: 0 });
  const [activeBeat, setActiveBeat] = useState<{
    barIndex: number;
    sliceIndex: number;
  } | null>(null);
  const [draggingPitch, setDraggingPitch] = useState<{
    barIndex: number;
    sliceIndex: number;
    degree: number;
    label: string;
  } | null>(null);

  const updateScrollMetrics = () => {
    const scroller = scrollContainerRef.current;
    if (!scroller) return;

    // Keep left pitch labels vertically synced in lockstep
    if (pitchLabelsRef.current) {
      pitchLabelsRef.current.scrollTop = scroller.scrollTop;
    }

    // Horizontal metrics
    const vw = scroller.clientWidth;
    const cw = scroller.scrollWidth;
    if (cw <= vw + 1) {
      setHMetrics({ thumbPct: 100, offsetPct: 0 });
    } else {
      const thumbPct = Math.max(10, (vw / cw) * 100);
      const ratio = scroller.scrollLeft / (cw - vw);
      setHMetrics({ thumbPct, offsetPct: ratio * (100 - thumbPct) });
    }

    // Vertical metrics
    const vh = scroller.clientHeight;
    const ch = scroller.scrollHeight;
    if (ch <= vh + 1) {
      setVMetrics({ thumbPct: 100, offsetPct: 0 });
    } else {
      const thumbPct = Math.max(10, (vh / ch) * 100);
      const ratio = scroller.scrollTop / (ch - vh);
      setVMetrics({ thumbPct, offsetPct: ratio * (100 - thumbPct) });
    }
  };

  const handleViewportScroll = () => {
    if (isAutoScrollingRef.current) {
      isAutoScrollingRef.current = false;
      return;
    }
    autoScrollFloatRef.current = null;
    updateScrollMetrics();
  };

  // Auto-scroll to lowest playable row when mounting or switching instruments
  const lastTrackTypeRef = useRef<string | null>(null);
  useEffect(() => {
    const scroller = scrollContainerRef.current;
    if (!scroller) return;
    const currentType = activeTrack?.instrumentType ?? null;
    const trackTypeChanged = lastTrackTypeRef.current !== currentType;
    lastTrackTypeRef.current = currentType;

    const raf = requestAnimationFrame(() => {
      if (isMelodicScrollable && (!hasCenteredBottomRef.current || trackTypeChanged)) {
        // Find the bottom-most enabled row so restricted instruments (e.g. Flute C4) open right in playable view
        let lowestPlayableIdx = rows.length - 1;
        for (let i = rows.length - 1; i >= 0; i--) {
          if (!rows[i].isDisabled) {
            lowestPlayableIdx = i;
            break;
          }
        }
        const bottomOfPlayablePx = (lowestPlayableIdx + 1) * MELODIC_ROW_HEIGHT_PX;
        scroller.scrollTop = Math.max(0, bottomOfPlayablePx - scroller.clientHeight);
        hasCenteredBottomRef.current = true;
      } else if (!isMelodicScrollable) {
        scroller.scrollTop = 0;
        hasCenteredBottomRef.current = false;
      }
      if (totalBars <= 2) {
        scroller.scrollLeft = 0;
      }
      updateScrollMetrics();
    });
    return () => cancelAnimationFrame(raf);
  }, [totalBars, isMelodicScrollable, activeTrack?.instrumentType]);

  // Observe both viewport and inner stage size so thumb proportions always stay 1:1
  useEffect(() => {
    const scroller = scrollContainerRef.current;
    const stage = overlayGridRef.current;
    if (!scroller) return;
    const ro = new ResizeObserver(() => {
      requestAnimationFrame(updateScrollMetrics);
    });
    ro.observe(scroller);
    if (stage) ro.observe(stage);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const engine = new PixiRollEngine();
    engineRef.current = engine;
    void engine.mount(host);

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        engine.resize(entry.contentRect.width, entry.contentRect.height);
      }
      updateScrollMetrics();
    });
    observer.observe(host);

    return () => {
      observer.disconnect();
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const unsubBeat = audioEngine.onBeatTrigger((event) => {
      if (event.trackId === activeTrackId) {
        setActiveBeat({ barIndex: event.barIndex, sliceIndex: event.sliceIndex });
      }
    });

    const unsubPlayhead = audioEngine.onPlayheadUpdate((snapshot) => {
      const state = useProjectStore.getState();
      const isThisLoopPlaying =
        state.playbackMode !== 'song' ||
        !snapshot.activeLoopId ||
        snapshot.activeLoopId === state.activeLoopId;
      const progress =
        state.playbackMode === 'song'
          ? (snapshot.loopProgress ?? snapshot.totalProgress)
          : snapshot.totalProgress;
      const pct = `${(progress * 100).toFixed(3)}%`;
      const el = domPlayheadRef.current;
      if (el) {
        el.style.opacity =
          isThisLoopPlaying && (state.isPlaying || snapshot.totalProgress > 0)
            ? '1'
            : '0';
        el.style.left = pct;
      }

      // Smooth 60fps auto-follow horizontal scroll ONLY while playing (zero React re-renders)
      if (
        state.isPlaying &&
        isThisLoopPlaying &&
        !hScrollDragRef.current &&
        !panRef.current
      ) {
        const scroller = scrollContainerRef.current;
        if (scroller) {
          const vw = scroller.clientWidth;
          const cw = scroller.scrollWidth;
          const maxScroll = cw - vw;
          if (maxScroll > 1) {
            const playheadX = progress * cw;
            const target = Math.max(0, Math.min(maxScroll, playheadX - vw * 0.35));
            const current = autoScrollFloatRef.current ?? scroller.scrollLeft;
            const delta = target - current;
            let next: number;
            if (Math.abs(delta) < 0.35) {
              next = target;
            } else if (delta < -vw * 0.5) {
              // Smooth rapid glide back to Bar 1 on loop wrap-around
              next = current + delta * 0.28;
            } else {
              next = current + delta * 0.18;
            }
            autoScrollFloatRef.current = next;

            if (Math.abs(scroller.scrollLeft - next) >= 0.5) {
              isAutoScrollingRef.current = true;
              scroller.scrollLeft = next;
              if (hThumbRef.current) {
                const thumbPct = Math.max(10, (vw / cw) * 100);
                const ratio = Math.max(0, Math.min(1, next / maxScroll));
                hThumbRef.current.style.width = `${thumbPct}%`;
                hThumbRef.current.style.left = `${ratio * (100 - thumbPct)}%`;
              }
            }
          }
        }
      }
    });

    return () => {
      unsubBeat();
      unsubPlayhead();
    };
  }, [activeTrackId]);

  useEffect(() => {
    if (!isPlaying) {
      setActiveBeat(null);
      autoScrollFloatRef.current = null;
      if (domPlayheadRef.current) {
        domPlayheadRef.current.style.opacity = '0';
      }
      updateScrollMetrics();
    }
  }, [isPlaying]);

  // Clear selection when switching active track
  useEffect(() => {
    setSelectedNoteId(null);
  }, [activeTrackId]);

  useEffect(() => {
    if (!activeTrack || !engineRef.current) return;
    engineRef.current.render({
      totalBars,
      beatsPerBar,
      slices: activeTrack.slices,
      notes: activeTrack.notes,
      ghostNotes,
      rowDegrees: rows.map((r) => r.degree),
      rowColors: rows.map((r) => r.color),
      rowEdgeColors: rows.map((r) => r.edgeColor),
      disabledRowIndices,
      selectedNoteId,
      isPercussion,
      activeBeat: isPlaying ? activeBeat : null,
      playheadTotalProgress: 0,
      isPlaying: false,
    });
  }, [
    activeTrack,
    totalBars,
    beatsPerBar,
    rows,
    disabledRowIndices,
    selectedNoteId,
    isPercussion,
    ghostNotes,
    activeBeat,
    isPlaying,
  ]);

  const columnWidths = activeTrack
    ? calculateSliceColumnWidths(activeTrack.slices, beatsPerBar)
    : [];

  const noteMap = useMemo(() => {
    const map = new Map<string, NonNullable<typeof activeTrack>['notes'][number]>();
    if (!activeTrack) return map;
    for (const note of activeTrack.notes) {
      map.set(`${note.barIndex}:${note.sliceIndex}:${note.scaleDegree}`, note);
    }
    return map;
  }, [activeTrack]);

  // Maps EVERY cell covered by a stretched note (including slices 2..spanSlices) to that NoteBlock
  const coveredNoteMap = useMemo(() => {
    const map = new Map<string, NonNullable<typeof activeTrack>['notes'][number]>();
    if (!activeTrack || activeTrack.slices.length === 0) return map;
    const slicesPerBar = activeTrack.slices.length;
    const totalSlots = totalBars * slicesPerBar;
    for (const note of activeTrack.notes) {
      const startSlot = note.barIndex * slicesPerBar + note.sliceIndex;
      const span = isPercussion
        ? 1
        : Math.max(1, Math.min(note.spanSlices ?? 1, totalSlots - startSlot));
      for (let off = 0; off < span; off++) {
        const slot = startSlot + off;
        const b = Math.floor(slot / slicesPerBar);
        const s = slot % slicesPerBar;
        map.set(`${b}:${s}:${note.scaleDegree}`, note);
      }
    }
    return map;
  }, [activeTrack, totalBars, isPercussion]);

  const getRowFromClientY = (clientY: number) => {
    const grid = overlayGridRef.current;
    if (!grid) return null;
    const rect = grid.getBoundingClientRect();
    if (rect.height <= 0) return null;
    const ratio = Math.max(0, Math.min(0.9999, (clientY - rect.top) / rect.height));
    const rowIdx = Math.floor(ratio * rows.length);
    return rows[rowIdx] ?? null;
  };

  const getSlotFromClientX = (
    clientX: number,
    allowRest = false
  ): { barIndex: number; sliceIndex: number } | null => {
    const grid = overlayGridRef.current;
    if (!grid || !activeTrack) return null;
    const rect = grid.getBoundingClientRect();
    if (rect.width <= 0) return null;

    const relX = Math.max(0, Math.min(rect.width - 0.01, clientX - rect.left));
    const barWidth = rect.width / totalBars;
    const barIndex = Math.min(totalBars - 1, Math.floor(relX / barWidth));
    const withinBarPct = ((relX - barIndex * barWidth) / barWidth) * 100;

    let accPct = 0;
    let sliceIndex = columnWidths.length - 1;
    for (let i = 0; i < columnWidths.length; i++) {
      accPct += columnWidths[i];
      if (withinBarPct <= accPct + 0.001) {
        sliceIndex = i;
        break;
      }
    }

    const slice = activeTrack.slices[sliceIndex];
    if (!slice || (!allowRest && slice.isRest)) return null;
    return { barIndex, sliceIndex };
  };

  const handleCellPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    barIndex: number,
    sliceIndex: number,
    degree: number,
    label: string,
    isDisabled: boolean
  ) => {
    // Ignore right/middle mouse buttons and multi-touch pan gestures
    if (
      e.button === 1 ||
      e.button === 2 ||
      panRef.current !== null ||
      (e.pointerType === 'touch' &&
        (activeTouchesRef.current.size >= 2 || suppressTouchUntilZeroRef.current))
    ) {
      return;
    }

    if (!activeTrack || isDisabled) {
      setSelectedNoteId(null);
      return;
    }

    // First check if the clicked cell is covered by an existing (possibly stretched) note!
    const coveringNote = coveredNoteMap.get(`${barIndex}:${sliceIndex}:${degree}`);
    if (coveringNote) {
      e.preventDefault();
      const slicesPerBar = activeTrack.slices.length;
      const clickedSlot = barIndex * slicesPerBar + sliceIndex;
      const noteStartSlot =
        coveringNote.barIndex * slicesPerBar + coveringNote.sliceIndex;

      setSelectedNoteId(coveringNote.id);
      audioEngine.previewNote(
        activeTrack.instrumentType,
        keySignature,
        coveringNote.scaleDegree,
        coveringNote.isChord
      );

      dragRef.current = {
        mode: 'move',
        noteId: coveringNote.id,
        barIndex: coveringNote.barIndex,
        sliceIndex: coveringNote.sliceIndex,
        grabSlotOffset: Math.max(0, clickedSlot - noteStartSlot),
        lastDegree: coveringNote.scaleDegree,
        lastSpan: coveringNote.spanSlices ?? 1,
        isChord: coveringNote.isChord,
        hasMoved: false,
      };
      setDraggingPitch({
        barIndex: coveringNote.barIndex,
        sliceIndex: coveringNote.sliceIndex,
        degree: coveringNote.scaleDegree,
        label,
      });

      if (overlayGridRef.current?.setPointerCapture) {
        try {
          overlayGridRef.current.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic pointer events
        }
      }
      return;
    }

    const slice = activeTrack.slices[sliceIndex];
    if (!slice || slice.isRest) {
      setSelectedNoteId(null);
      return;
    }

    e.preventDefault();
    const isChord = false;

    const noteId = upsertNote(activeTrack.id, {
      barIndex,
      sliceIndex,
      scaleDegree: degree,
      isChord,
    });

    setSelectedNoteId(noteId);

    audioEngine.previewNote(
      activeTrack.instrumentType,
      keySignature,
      degree,
      isChord
    );

    dragRef.current = {
      mode: 'move',
      noteId,
      barIndex,
      sliceIndex,
      grabSlotOffset: 0,
      lastDegree: degree,
      lastSpan: 1,
      isChord,
      hasMoved: false,
      createdOnThisDown: true,
    };
    setDraggingPitch({ barIndex, sliceIndex, degree, label });

    if (overlayGridRef.current?.setPointerCapture) {
      try {
        overlayGridRef.current.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic pointer events
      }
    }
  };

  const handleResizePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    noteId: string,
    barIndex: number,
    sliceIndex: number,
    degree: number,
    currentSpan: number,
    isChord: boolean
  ) => {
    if (
      !activeTrack ||
      isPercussion ||
      e.button === 1 ||
      e.button === 2 ||
      panRef.current !== null
    ) {
      return;
    }
    e.stopPropagation();
    e.preventDefault();

    dragRef.current = {
      mode: 'resize',
      noteId,
      barIndex,
      sliceIndex,
      grabSlotOffset: 0,
      lastDegree: degree,
      lastSpan: currentSpan,
      isChord,
      hasMoved: false,
    };
    setIsDraggingNote(true);
    setResizingDurationBeats(
      computeNoteDurationBeats(
        activeTrack.slices,
        totalBars,
        barIndex,
        sliceIndex,
        currentSpan
      )
    );

    if (overlayGridRef.current?.setPointerCapture) {
      try {
        overlayGridRef.current.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
  };

  const handleGridPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !activeTrack) return;

    e.preventDefault();

    if (drag.mode === 'resize') {
      const slot = getSlotFromClientX(e.clientX, true);
      if (!slot) return;
      const slicesPerBar = activeTrack.slices.length;
      const startSlot = drag.barIndex * slicesPerBar + drag.sliceIndex;
      const targetSlot = slot.barIndex * slicesPerBar + slot.sliceIndex;
      const nextSpan = Math.max(1, targetSlot - startSlot + 1);
      if (nextSpan === drag.lastSpan) return;

      drag.lastSpan = nextSpan;
      drag.hasMoved = true;
      resizeNote(activeTrack.id, drag.noteId, nextSpan);
      setResizingDurationBeats(
        computeNoteDurationBeats(
          activeTrack.slices,
          totalBars,
          drag.barIndex,
          drag.sliceIndex,
          nextSpan
        )
      );
      return;
    }

    const nextRow = getRowFromClientY(e.clientY);
    const pointerSlot = getSlotFromClientX(e.clientX, drag.grabSlotOffset > 0);
    if (!nextRow || nextRow.isDisabled) return;

    let targetBar = drag.barIndex;
    let targetSlice = drag.sliceIndex;
    if (pointerSlot && activeTrack.slices.length > 0) {
      const slicesPerBar = activeTrack.slices.length;
      const totalSlots = totalBars * slicesPerBar;
      const rawStartSlot = Math.max(
        0,
        Math.min(
          totalSlots - 1,
          pointerSlot.barIndex * slicesPerBar +
            pointerSlot.sliceIndex -
            drag.grabSlotOffset
        )
      );
      const candidateBar = Math.floor(rawStartSlot / slicesPerBar);
      const candidateSlice = rawStartSlot % slicesPerBar;
      if (!activeTrack.slices[candidateSlice]?.isRest) {
        targetBar = candidateBar;
        targetSlice = candidateSlice;
      }
    }
    const targetDegree = nextRow.degree;

    if (
      targetBar === drag.barIndex &&
      targetSlice === drag.sliceIndex &&
      targetDegree === drag.lastDegree
    ) {
      return;
    }

    drag.barIndex = targetBar;
    drag.sliceIndex = targetSlice;
    drag.lastDegree = targetDegree;
    drag.hasMoved = true;
    setIsDraggingNote(true);

    moveNote(activeTrack.id, drag.noteId, targetBar, targetSlice, targetDegree);

    setDraggingPitch({
      barIndex: targetBar,
      sliceIndex: targetSlice,
      degree: targetDegree,
      label: nextRow.label,
    });

    audioEngine.previewNote(
      activeTrack.instrumentType,
      keySignature,
      targetDegree,
      drag.isChord
    );
  };

  const handleGridPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setIsDraggingNote(false);
    setDraggingPitch(null);
    setResizingDurationBeats(null);
    if (overlayGridRef.current?.releasePointerCapture) {
      try {
        overlayGridRef.current.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
  };

  // --- Free 2D Canvas Panning: Right/Middle Mouse Button OR Two-Finger Touch ---
  const getTouchMidpoint = () => {
    const pts = Array.from(activeTouchesRef.current.values());
    if (pts.length < 2) return null;
    return {
      x: (pts[0].x + pts[1].x) / 2,
      y: (pts[0].y + pts[1].y) / 2,
    };
  };

  const handleViewportPointerDownCapture = (
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    const scroller = scrollContainerRef.current;
    if (!scroller) return;

    // 1. Mouse Right-Click (button 2) or Middle-Click (button 1) pan
    if (e.pointerType !== 'touch' && (e.button === 1 || e.button === 2)) {
      e.preventDefault();
      e.stopPropagation();
      panRef.current = {
        type: 'mouse',
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startScrollLeft: scroller.scrollLeft,
        startScrollTop: scroller.scrollTop,
      };
      setIsPanningCanvas(true);
      try {
        scroller.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic events
      }
      return;
    }

    // 2. Touch multi-pointer tracking (2-finger pan)
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
      });

      if (activeTouchesRef.current.size >= 2) {
        e.preventDefault();
        e.stopPropagation();
        suppressTouchUntilZeroRef.current = true;

        // Revert any accidental note created milliseconds earlier by Finger #1
        const existingDrag = dragRef.current;
        if (existingDrag && activeTrack) {
          if (existingDrag.createdOnThisDown && !existingDrag.hasMoved) {
            removeNote(activeTrack.id, existingDrag.noteId);
          }
          dragRef.current = null;
          setIsDraggingNote(false);
          setDraggingPitch(null);
          setResizingDurationBeats(null);
          setSelectedNoteId(null);
        }

        const mid = getTouchMidpoint();
        if (mid) {
          panRef.current = {
            type: 'touch',
            startX: mid.x,
            startY: mid.y,
            startScrollLeft: scroller.scrollLeft,
            startScrollTop: scroller.scrollTop,
          };
          setIsPanningCanvas(true);
        }
      }
    }
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const scroller = scrollContainerRef.current;
    const pan = panRef.current;
    if (!scroller || !pan) return;

    if (pan.type === 'mouse' && e.pointerId === pan.pointerId) {
      e.preventDefault();
      e.stopPropagation();
      scroller.scrollLeft = pan.startScrollLeft - (e.clientX - pan.startX);
      scroller.scrollTop = pan.startScrollTop - (e.clientY - pan.startY);
      updateScrollMetrics();
      return;
    }

    if (pan.type === 'touch' && e.pointerType === 'touch') {
      if (!activeTouchesRef.current.has(e.pointerId)) return;
      activeTouchesRef.current.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
      });
      const mid = getTouchMidpoint();
      if (!mid) return;
      e.preventDefault();
      e.stopPropagation();
      scroller.scrollLeft = pan.startScrollLeft - (mid.x - pan.startX);
      scroller.scrollTop = pan.startScrollTop - (mid.y - pan.startY);
      updateScrollMetrics();
    }
  };

  const handleViewportPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const scroller = scrollContainerRef.current;
    const pan = panRef.current;

    if (e.pointerType === 'touch') {
      activeTouchesRef.current.delete(e.pointerId);
      if (activeTouchesRef.current.size < 2 && pan?.type === 'touch') {
        panRef.current = null;
        setIsPanningCanvas(false);
      }
      if (activeTouchesRef.current.size === 0) {
        suppressTouchUntilZeroRef.current = false;
      }
      return;
    }

    if (pan?.type === 'mouse' && e.pointerId === pan.pointerId) {
      panRef.current = null;
      setIsPanningCanvas(false);
      try {
        scroller?.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
  };

  // --- Horizontal 1:1 Proportional Hardware Scrollbar Handlers ---
  const handleHThumbPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const scroller = scrollContainerRef.current;
    const track = hTrackRef.current;
    if (!scroller || !track) return;

    const maxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    if (maxScroll <= 0) return;
    const trackRect = track.getBoundingClientRect();
    const thumbPx = (hMetrics.thumbPct / 100) * trackRect.width;
    const maxThumbTravel = Math.max(1, trackRect.width - thumbPx);

    hScrollDragRef.current = {
      startClient: e.clientX,
      startScroll: scroller.scrollLeft,
      maxScroll,
      maxThumbTravel,
    };
    try {
      track.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleHTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const scroller = scrollContainerRef.current;
    const track = hTrackRef.current;
    if (!scroller || !track) return;

    const maxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    if (maxScroll <= 0) return;
    const trackRect = track.getBoundingClientRect();
    const thumbPx = (hMetrics.thumbPct / 100) * trackRect.width;
    const maxThumbTravel = Math.max(1, trackRect.width - thumbPx);

    const clickOffset = e.clientX - trackRect.left - thumbPx / 2;
    const ratio = Math.max(0, Math.min(1, clickOffset / maxThumbTravel));
    scroller.scrollLeft = ratio * maxScroll;
    updateScrollMetrics();

    hScrollDragRef.current = {
      startClient: e.clientX,
      startScroll: scroller.scrollLeft,
      maxScroll,
      maxThumbTravel,
    };
    try {
      track.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleHTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = hScrollDragRef.current;
    const scroller = scrollContainerRef.current;
    if (!drag || !scroller) return;
    e.preventDefault();
    const delta = e.clientX - drag.startClient;
    const next =
      drag.startScroll + (delta / drag.maxThumbTravel) * drag.maxScroll;
    scroller.scrollLeft = Math.max(0, Math.min(drag.maxScroll, next));
    updateScrollMetrics();
  };

  const handleHTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hScrollDragRef.current) return;
    hScrollDragRef.current = null;
    try {
      hTrackRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  // --- Vertical 1:1 Proportional Hardware Scrollbar Handlers ---
  const handleVThumbPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const scroller = scrollContainerRef.current;
    const track = vTrackRef.current;
    if (!scroller || !track) return;

    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    if (maxScroll <= 0) return;
    const trackRect = track.getBoundingClientRect();
    const thumbPx = (vMetrics.thumbPct / 100) * trackRect.height;
    const maxThumbTravel = Math.max(1, trackRect.height - thumbPx);

    vScrollDragRef.current = {
      startClient: e.clientY,
      startScroll: scroller.scrollTop,
      maxScroll,
      maxThumbTravel,
    };
    try {
      track.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleVTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const scroller = scrollContainerRef.current;
    const track = vTrackRef.current;
    if (!scroller || !track) return;

    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    if (maxScroll <= 0) return;
    const trackRect = track.getBoundingClientRect();
    const thumbPx = (vMetrics.thumbPct / 100) * trackRect.height;
    const maxThumbTravel = Math.max(1, trackRect.height - thumbPx);

    const clickOffset = e.clientY - trackRect.top - thumbPx / 2;
    const ratio = Math.max(0, Math.min(1, clickOffset / maxThumbTravel));
    scroller.scrollTop = ratio * maxScroll;
    updateScrollMetrics();

    vScrollDragRef.current = {
      startClient: e.clientY,
      startScroll: scroller.scrollTop,
      maxScroll,
      maxThumbTravel,
    };
    try {
      track.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleVTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = vScrollDragRef.current;
    const scroller = scrollContainerRef.current;
    if (!drag || !scroller) return;
    e.preventDefault();
    const delta = e.clientY - drag.startClient;
    const next =
      drag.startScroll + (delta / drag.maxThumbTravel) * drag.maxScroll;
    scroller.scrollTop = Math.max(0, Math.min(drag.maxScroll, next));
    updateScrollMetrics();
  };

  const handleVTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!vScrollDragRef.current) return;
    vScrollDragRef.current = null;
    try {
      vTrackRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const barIndices = Array.from({ length: totalBars }, (_, i) => i);

  // Compute exact percentage coordinates of the selected note for floating OLED pill & right resize handle
  const selectedNoteOverlay = useMemo(() => {
    if (!activeTrack || !selectedNoteId) return null;
    const note = activeTrack.notes.find((n) => n.id === selectedNoteId);
    if (!note || note.barIndex < 0 || note.barIndex >= totalBars) return null;
    const rowIdx = rows.findIndex((r) => r.degree === note.scaleDegree);
    if (rowIdx < 0) return null;

    const startBeats = getSliceStartBeats(activeTrack.slices);
    const sliceStartBeat = startBeats[note.sliceIndex] ?? 0;
    const totalBeatsAllBars = totalBars * beatsPerBar;
    const noteStartBeat = note.barIndex * beatsPerBar + sliceStartBeat;
    const durBeats = computeNoteDurationBeats(
      activeTrack.slices,
      totalBars,
      note.barIndex,
      note.sliceIndex,
      note.spanSlices ?? 1
    );

    const leftPct = (noteStartBeat / totalBeatsAllBars) * 100;
    const widthPct = (durBeats / totalBeatsAllBars) * 100;
    const topPct = (rowIdx / rows.length) * 100;
    const heightPct = (1 / rows.length) * 100;

    return {
      note,
      rowIdx,
      durBeats,
      leftPct,
      widthPct,
      rightPct: Math.min(100, leftPct + widthPct),
      centerPct: Math.max(6, Math.min(94, leftPct + widthPct / 2)),
      topPct,
      heightPct,
      placePillBelow: rowIdx === 0,
    };
  }, [activeTrack, selectedNoteId, totalBars, beatsPerBar, rows]);

  // Direct right-edge 3-dot resize hit zones for EVERY melodic note (no white overlay box needed)
  const melodicResizeZones = useMemo(() => {
    if (!activeTrack || isPercussion) return [];
    const slicesPerBar = activeTrack.slices.length;
    if (slicesPerBar === 0 || rows.length === 0) return [];
    const colWidths = calculateSliceColumnWidths(activeTrack.slices, beatsPerBar);
    const totalSlots = totalBars * slicesPerBar;
    const rowIndexByDegree = new Map<number, number>();
    rows.forEach((r, idx) => rowIndexByDegree.set(r.degree, idx));

    const zones: Array<{
      note: (typeof activeTrack.notes)[number];
      rightPct: number;
      topPct: number;
      heightPct: number;
    }> = [];

    for (const note of activeTrack.notes) {
      if (note.barIndex < 0 || note.barIndex >= totalBars) continue;
      const rowIdx = rowIndexByDegree.get(note.scaleDegree);
      if (rowIdx === undefined) continue;

      let leftWithinBar = 0;
      for (let i = 0; i < note.sliceIndex; i++) {
        leftWithinBar += colWidths[i] ?? 0;
      }
      const leftPct = ((note.barIndex + leftWithinBar / 100) / totalBars) * 100;

      const startSlot = note.barIndex * slicesPerBar + note.sliceIndex;
      const safeSpan = Math.max(
        1,
        Math.min(note.spanSlices ?? 1, totalSlots - startSlot)
      );
      let widthPct = 0;
      for (let off = 0; off < safeSpan; off++) {
        const s = (startSlot + off) % slicesPerBar;
        widthPct += (colWidths[s] ?? 0) / totalBars;
      }

      zones.push({
        note,
        rightPct: Math.min(100, leftPct + widthPct),
        topPct: (rowIdx / rows.length) * 100,
        heightPct: (1 / rows.length) * 100,
      });
    }

    return zones;
  }, [activeTrack, isPercussion, totalBars, beatsPerBar, rows]);

  return (
    <section
      data-testid="dynamic-piano-roll"
      data-active-track-id={activeTrack?.id}
      data-instrument-type={activeTrack?.instrumentType}
      className="touch-canvas op-recessed relative flex flex-col gap-2 p-2.5 rounded-xl h-full overflow-hidden"
    >
      {/* Mobile Portrait Quick Instrument Switcher (switch tracks directly inside Piano Roll tab) */}
      {isMobilePortrait && tracks.length > 1 && (
        <div
          data-testid="mobile-roll-track-bar"
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0 pb-0.5"
        >
          {tracks.map((tr) => {
            const isActive = tr.id === activeTrack?.id;
            const ringColor = TRACK_RING_COLORS[tr.instrumentType];
            return (
              <button
                key={`m-tr-${tr.id}`}
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  setActiveTrack(tr.id);
                }}
                className={`h-8 px-2.5 rounded-lg text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-all ${
                  isActive
                    ? 'bg-[#1C1C1E] text-[#F5F4F0]'
                    : 'bg-[#F5F4F0] text-[#4E4C46] border border-[#CBC7BC]'
                } ${tr.isMuted ? 'opacity-45' : ''}`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: ringColor }}
                />
                <span>
                  {t.instruments[normalizeInstrumentId(tr.instrumentType)]}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Top Control Strip: 3 Categorized Segmented Hardware Switches (拍號 / 調性 / 小節) */}
      <div
        className={`flex items-center justify-between gap-2 shrink-0 pl-1 ${
          isMobilePortrait
            ? 'flex-nowrap overflow-x-auto no-scrollbar'
            : 'flex-wrap'
        }`}
      >
        <div
          className={`flex items-center gap-2.5 ${
            isMobilePortrait ? 'flex-nowrap shrink-0' : 'flex-wrap'
          }`}
        >
          {/* Meter Segmented Slider (拍號: 3/4 | 4/4) with centered springy thumb */}
          <div
            data-testid="meter-switch-group"
            className="inline-flex items-center gap-2 p-1 pl-2.5 rounded-xl bg-[#CECAC0] shadow-[inset_0_1px_3px_rgba(28,28,30,0.16)]"
          >
            <span className="text-[11px] font-bold text-[#5C5952] tracking-wider">
              {t.roll.meter}
            </span>
            <div className="relative grid grid-cols-2 items-center">
              <div
                aria-hidden="true"
                style={{
                  width: '50%',
                  transform: `translateX(${Math.max(0, METER_OPTIONS.indexOf(beatsPerBar)) * 100}%)`,
                  transition: 'transform 320ms cubic-bezier(0.34, 1.48, 0.64, 1)',
                }}
                className="pointer-events-none absolute top-0 bottom-0 left-0 rounded-lg bg-[#F5F4F0] shadow-[0_1px_3px_rgba(28,28,30,0.2)]"
              />
              {METER_OPTIONS.map((meter) => {
                const isSelected = beatsPerBar === meter;
                return (
                  <button
                    key={meter}
                    type="button"
                    data-testid={`meter-btn-${meter}`}
                    data-pressed={isSelected ? 'true' : 'false'}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setBeatsPerBar(meter);
                    }}
                    className={`relative z-10 h-9 w-[54px] rounded-lg font-mono-tech font-extrabold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      isSelected
                        ? 'text-[#1C1C1E]'
                        : 'text-[#5C5952] hover:text-[#1C1C1E]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full transition-colors ${
                        isSelected
                          ? 'bg-[#FF4D00] shadow-[0_0_5px_#FF4D00]'
                          : 'bg-[#A8A498]'
                      }`}
                    />
                    <span>{meter}/4</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Key Segmented Slider (調性: C | F | G) with centered springy thumb */}
          <div
            data-testid="key-keyboard-group"
            className="inline-flex items-center gap-2 p-1 pl-2.5 rounded-xl bg-[#CECAC0] shadow-[inset_0_1px_3px_rgba(28,28,30,0.16)]"
          >
            <span className="text-[11px] font-bold text-[#5C5952] tracking-wider">
              {t.roll.key}
            </span>
            <div className="relative grid grid-cols-3 items-center">
              <div
                aria-hidden="true"
                style={{
                  width: `${100 / KEY_OPTIONS.length}%`,
                  transform: `translateX(${Math.max(0, KEY_OPTIONS.indexOf(keySignature)) * 100}%)`,
                  transition: 'transform 320ms cubic-bezier(0.34, 1.48, 0.64, 1)',
                }}
                className="pointer-events-none absolute top-0 bottom-0 left-0 rounded-lg bg-[#F5F4F0] shadow-[0_1px_3px_rgba(28,28,30,0.2)]"
              />
              {KEY_OPTIONS.map((key) => {
                const isSelected = keySignature === key;
                return (
                  <button
                    key={key}
                    type="button"
                    data-testid={`key-btn-${key}`}
                    data-pressed={isSelected ? 'true' : 'false'}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setKeySignature(key);
                    }}
                    className={`relative z-10 h-9 w-10 rounded-lg font-mono-tech font-extrabold text-xs inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                      isSelected
                        ? 'text-[#1C1C1E]'
                        : 'text-[#5C5952] hover:text-[#1C1C1E]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full transition-colors ${
                        isSelected
                          ? 'bg-[#FF4D00] shadow-[0_0_5px_#FF4D00]'
                          : 'bg-[#A8A498]'
                      }`}
                    />
                    <span>{key}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bars Segmented Slider (小節: 1 | 2 | 4 | 8) with centered springy thumb */}
        <div
          data-testid="bar-lever-switch"
          className="inline-flex items-center gap-2 p-1 pl-2.5 rounded-xl bg-[#CECAC0] shadow-[inset_0_1px_3px_rgba(28,28,30,0.16)] shrink-0"
        >
          <span className="text-[11px] font-bold text-[#5C5952] tracking-wider">
            {t.roll.bars}
          </span>
          <div className="relative grid grid-cols-4 items-center">
            <div
              aria-hidden="true"
              style={{
                width: `${100 / BAR_OPTIONS.length}%`,
                transform: `translateX(${Math.max(0, BAR_OPTIONS.indexOf(totalBars)) * 100}%)`,
                transition: 'transform 320ms cubic-bezier(0.34, 1.48, 0.64, 1)',
              }}
              className="pointer-events-none absolute top-0 bottom-0 left-0 rounded-lg bg-[#F5F4F0] shadow-[0_1px_3px_rgba(28,28,30,0.2)]"
            />
            {BAR_OPTIONS.map((bars) => {
              const isSelected = totalBars === bars;
              return (
                <button
                  key={bars}
                  type="button"
                  data-testid={`bars-btn-${bars}`}
                  data-pressed={isSelected ? 'true' : 'false'}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setTotalBars(bars);
                  }}
                  className={`relative z-10 h-9 w-10 rounded-lg font-mono-tech font-extrabold text-xs inline-flex items-center justify-center cursor-pointer transition-colors ${
                    isSelected
                      ? 'text-[#FF4D00]'
                      : 'text-[#5C5952] hover:text-[#1C1C1E]'
                  }`}
                >
                  {bars}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Piano Roll Body: Left synced Pitch Labels + Center Scrollable Stage + Right Vertical Hardware Scrollbar */}
      <div className="flex-1 flex gap-2 min-h-0 overflow-hidden">
        {/* Synced Industrial Enamel Pitch / Percussion Keycap Tabs */}
        <div
          ref={pitchLabelsRef}
          className={`${
            isPercussion ? 'w-16' : 'w-14'
          } h-full overflow-hidden shrink-0`}
        >
          <div
            style={{ height: stageHeightStyle }}
            className="flex flex-col justify-between"
          >
            {rows.map((row) => (
              <div
                key={row.degree}
                data-testid={`pitch-row-label-${row.degree}`}
                data-disabled={row.isDisabled ? 'true' : 'false'}
                className={`flex-1 flex items-center justify-center my-0.5 px-1 font-mono-tech text-xs sm:text-sm font-bold rounded-lg transition-opacity ${
                  row.isDisabled
                    ? 'text-[#8C887E] opacity-55'
                    : 'text-[#F5F4F0]'
                }`}
                style={{
                  backgroundColor: row.isDisabled ? '#C8C4B8' : row.color,
                  boxShadow: row.isDisabled
                    ? 'inset 0 1px 2px rgba(28,28,30,0.12)'
                    : `0 2px 0 ${row.edgeColor}`,
                }}
              >
                {row.label}
              </div>
            ))}
          </div>
        </div>

        {/* Native-scrollbar-free 2D Scroll Viewport (Right/Middle mouse & 2-finger pan) */}
        <div
          ref={scrollContainerRef}
          onScroll={handleViewportScroll}
          onContextMenu={(e) => e.preventDefault()}
          onMouseDown={(e) => {
            if (e.button === 1) e.preventDefault();
          }}
          onPointerDownCapture={handleViewportPointerDownCapture}
          onPointerMove={handleViewportPointerMove}
          onPointerUp={handleViewportPointerUp}
          onPointerCancel={handleViewportPointerUp}
          className={`no-scrollbar relative flex-1 h-full overflow-auto rounded-lg ${
            isPanningCanvas ? 'cursor-grabbing' : ''
          }`}
        >
          <div
            ref={overlayGridRef}
            data-testid="piano-roll-stage"
            style={{
              width: `${stageWidthPercent}%`,
              height: stageHeightStyle,
            }}
            onPointerMove={handleGridPointerMove}
            onPointerUp={handleGridPointerUp}
            onPointerCancel={handleGridPointerUp}
            className="touch-canvas relative"
          >
            {/* PixiJS 2D WebGL rendering layer */}
            <div
              ref={canvasHostRef}
              data-testid="pixi-roll-canvas-host"
              className="absolute inset-0 pointer-events-none"
            />

            {/* Crisp Tone.Draw-driven vertical playhead scanline */}
            <div
              ref={domPlayheadRef}
              data-testid="roll-playhead-line"
              style={{ left: '0%', opacity: 0 }}
              className="absolute top-0 bottom-0 w-0.5 bg-[#1C1C1E] pointer-events-none z-20 will-change-[left]"
            >
              <span className="absolute -top-0.5 -left-[4px] w-2.5 h-2.5 rounded-full bg-[#FF4D00] shadow-[0_0_6px_#FF4D00]" />
            </div>

            {/* Non-interactive DOM mirror for same-hue 18% Ghost Notes */}
            <div
              data-testid="ghost-notes-layer"
              className="absolute inset-0 pointer-events-none z-[5]"
            >
              {ghostNotes.map((g) => (
                <div
                  key={`${g.trackId}-${g.barIndex}-${g.sliceIndex}-${g.scaleDegree}`}
                  data-testid={`ghost-note-${g.trackId}-${g.barIndex}-${g.sliceIndex}`}
                  data-ghost-degree={g.scaleDegree}
                  data-opacity="0.18"
                  className="sr-only"
                />
              ))}
            </div>

            {/* Synchronized transparent DOM interaction & accessibility overlay */}
            <div className="relative z-10 flex h-full w-full">
              {barIndices.map((barIdx) => (
                <div
                  key={barIdx}
                  data-testid={`roll-bar-${barIdx}`}
                  className="flex h-full"
                  style={{ width: `${100 / totalBars}%` }}
                >
                  {columnWidths.map((widthPct, sliceIdx) => {
                    const slice = activeTrack?.slices[sliceIdx];
                    const isRest = Boolean(slice?.isRest);

                    return (
                      <div
                        key={`${barIdx}-${sliceIdx}`}
                        data-testid={`roll-col-${barIdx}-${sliceIdx}`}
                        data-width-pct={widthPct.toFixed(2)}
                        style={{ width: `${widthPct}%` }}
                        className="flex flex-col h-full"
                      >
                        {rows.map((row) => {
                          const note = noteMap.get(
                            `${barIdx}:${sliceIdx}:${row.degree}`
                          );
                          const isNoteHere = Boolean(note);
                          const isDraggingThis =
                            draggingPitch?.barIndex === barIdx &&
                            draggingPitch?.sliceIndex === sliceIdx &&
                            draggingPitch?.degree === row.degree;

                          return (
                            <div
                              key={`${barIdx}-${sliceIdx}-${row.degree}`}
                              data-testid={`roll-cell-${barIdx}-${sliceIdx}-${row.degree}`}
                              data-rest={isRest ? 'true' : 'false'}
                              data-out-of-range={row.isDisabled ? 'true' : 'false'}
                              data-has-note={isNoteHere ? 'true' : 'false'}
                              data-chord={
                                isNoteHere && note?.isChord ? 'true' : 'false'
                              }
                              onPointerDown={(e) =>
                                handleCellPointerDown(
                                  e,
                                  barIdx,
                                  sliceIdx,
                                  row.degree,
                                  row.label,
                                  row.isDisabled
                                )
                              }
                              className={`relative flex-1 flex items-center justify-center ${
                                isRest || row.isDisabled
                                  ? 'cursor-not-allowed'
                                  : 'cursor-pointer hover:bg-[#1C1C1E]/5'
                              }`}
                            >
                              {isNoteHere && note && (
                                <div
                                  data-testid={`note-block-${barIdx}-${sliceIdx}`}
                                  data-note-id={note.id}
                                  data-degree={note.scaleDegree}
                                  data-chord={note.isChord ? 'true' : 'false'}
                                  data-span-slices={note.spanSlices ?? 1}
                                  data-visual-layers={note.isChord ? '3' : '1'}
                                  className="relative w-full h-full pointer-events-none"
                                >
                                  {isDraggingThis && isDraggingNote && (
                                    <span
                                      data-testid="drag-pitch-bubble"
                                      className="op-oled absolute -top-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded text-[10px] font-bold pointer-events-none z-30 whitespace-nowrap"
                                    >
                                      {draggingPitch.label}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            {/* Always-Active Transparent Right-Edge 3-Dot Resize Zones (works even before selecting!) */}
            {!isPercussion && activeTrack && melodicResizeZones.length > 0 && (
              <div className="absolute inset-0 pointer-events-none z-[15]">
                {melodicResizeZones.map(({ note, rightPct, topPct, heightPct }) => {
                  const isActivelyResizingThis =
                    resizingDurationBeats !== null &&
                    dragRef.current?.noteId === note.id;
                  return (
                    <div
                      key={`resize-zone-${note.id}`}
                      data-testid={`note-resize-handle-${note.barIndex}-${note.sliceIndex}`}
                      title={t.roll.resizeHint}
                      onPointerDown={(e) => {
                        setSelectedNoteId(note.id);
                        handleResizePointerDown(
                          e,
                          note.id,
                          note.barIndex,
                          note.sliceIndex,
                          note.scaleDegree,
                          note.spanSlices ?? 1,
                          note.isChord
                        );
                      }}
                      style={{
                        left: `calc(${rightPct}% - 18px)`,
                        top: `calc(${topPct}% + 4px)`,
                        height: `calc(${heightPct}% - 8px)`,
                      }}
                      className="pointer-events-auto absolute w-5 cursor-ew-resize"
                    >
                      {isActivelyResizingThis && (
                        <span
                          data-testid="resize-duration-bubble"
                          className="op-oled absolute -top-7 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded text-[11px] font-bold whitespace-nowrap pointer-events-none z-30"
                        >
                          {Number(resizingDurationBeats.toFixed(2))}{' '}
                          {t.roll.beatsUnit}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Selected Note Overlay: Floating Carbon OLED Action Pill (Scheme 1C) */}
            {selectedNoteOverlay && activeTrack && (
              <div className="absolute inset-0 pointer-events-none z-20">
                {/* Floating 44px OLED Action Pill (hidden while actively dragging/resizing) */}
                {!isDraggingNote && (
                  <div
                    data-testid="note-action-pill"
                    style={{
                      left: `${selectedNoteOverlay.centerPct}%`,
                      top: selectedNoteOverlay.placePillBelow
                        ? `calc(${selectedNoteOverlay.topPct + selectedNoteOverlay.heightPct}% + 6px)`
                        : `calc(${selectedNoteOverlay.topPct}% - 54px)`,
                    }}
                    className="op-oled pointer-events-auto absolute -translate-x-1/2 flex items-center gap-1.5 p-1 rounded-xl border border-[#3E3E44] shadow-xl z-30"
                  >
                    {!isPercussion && (
                      <button
                        type="button"
                        title={t.roll.toggleChord}
                        aria-label={t.roll.toggleChord}
                        data-testid={`chord-toggle-${selectedNoteOverlay.note.barIndex}-${selectedNoteOverlay.note.sliceIndex}`}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          const nextChord = !selectedNoteOverlay.note.isChord;
                          toggleNoteChord(activeTrack.id, selectedNoteOverlay.note.id);
                          audioEngine.previewNote(
                            activeTrack.instrumentType,
                            keySignature,
                            selectedNoteOverlay.note.scaleDegree,
                            nextChord
                          );
                        }}
                        className={`w-11 h-11 rounded-lg flex items-center justify-center cursor-pointer transition active:translate-y-0.5 ${
                          selectedNoteOverlay.note.isChord
                            ? 'bg-[#FF4D00] text-[#F5F4F0] shadow-[0_2px_0_#B83700]'
                            : 'bg-[#2C2C30] text-[#F5F4F0] hover:bg-[#3C3C42]'
                        }`}
                      >
                        <Layers className="w-5 h-5" />
                      </button>
                    )}

                    <button
                      type="button"
                      title={t.roll.removeNote}
                      aria-label={t.roll.removeNote}
                      data-testid={`note-delete-${selectedNoteOverlay.note.barIndex}-${selectedNoteOverlay.note.sliceIndex}`}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        removeNote(activeTrack.id, selectedNoteOverlay.note.id);
                        setSelectedNoteId(null);
                      }}
                      className="w-11 h-11 rounded-lg bg-[#2C2C30] text-[#F5F4F0] hover:bg-[#C83E37] flex items-center justify-center cursor-pointer transition active:translate-y-0.5"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Custom 1:1 Proportional Vertical Hardware Scrollbar (32+1 degrees) */}
        <div
          data-testid="roll-vscroll-bar"
          className="w-8 h-full shrink-0 flex flex-col"
        >
          <div
            ref={vTrackRef}
            data-testid="roll-vscroll-track"
            onPointerDown={handleVTrackPointerDown}
            onPointerMove={handleVTrackPointerMove}
            onPointerUp={handleVTrackPointerUp}
            onPointerCancel={handleVTrackPointerUp}
            className="touch-canvas relative w-full h-full rounded-lg bg-[#CECAC0] shadow-[inset_0_2px_4px_rgba(28,28,30,0.18)] cursor-pointer p-1"
          >
            <div
              data-testid="roll-vscroll-thumb"
              data-height-pct={vMetrics.thumbPct.toFixed(1)}
              onPointerDown={handleVThumbPointerDown}
              style={{
                height: `${vMetrics.thumbPct}%`,
                top: `${vMetrics.offsetPct}%`,
              }}
              className="op-keycap relative w-full rounded-md flex items-center justify-center cursor-grab active:cursor-grabbing"
            >
              <svg
                width="12"
                height="14"
                viewBox="0 0 12 14"
                shapeRendering="crispEdges"
                className="pointer-events-none shrink-0"
                aria-hidden="true"
              >
                <rect x="0" y="1" width="12" height="2" fill="#9E9A8F" />
                <rect x="0" y="6" width="12" height="2" fill="#9E9A8F" />
                <rect x="0" y="11" width="12" height="2" fill="#9E9A8F" />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* Persistent Custom 1:1 Proportional Horizontal Hardware Scrollbar */}
      <div
        data-testid="roll-hscroll-bar"
        className={`flex items-center ${
          isPercussion ? 'pl-18' : 'pl-16'
        } pr-10 pt-0.5 shrink-0`}
      >
        <div
          ref={hTrackRef}
          data-testid="roll-scroll-track"
          onPointerDown={handleHTrackPointerDown}
          onPointerMove={handleHTrackPointerMove}
          onPointerUp={handleHTrackPointerUp}
          onPointerCancel={handleHTrackPointerUp}
          className="touch-canvas relative w-full h-8 rounded-lg bg-[#CECAC0] shadow-[inset_0_2px_4px_rgba(28,28,30,0.18)] cursor-pointer p-1"
        >
          <div
            ref={hThumbRef}
            data-testid="roll-scroll-thumb"
            data-width-pct={hMetrics.thumbPct.toFixed(1)}
            onPointerDown={handleHThumbPointerDown}
            style={{
              width: `${hMetrics.thumbPct}%`,
              left: `${hMetrics.offsetPct}%`,
            }}
            className="op-keycap relative h-full rounded-md flex items-center justify-center cursor-grab active:cursor-grabbing"
          >
            <svg
              width="14"
              height="12"
              viewBox="0 0 14 12"
              shapeRendering="crispEdges"
              className="pointer-events-none shrink-0"
              aria-hidden="true"
            >
              <rect x="1" y="0" width="2" height="12" fill="#9E9A8F" />
              <rect x="6" y="0" width="2" height="12" fill="#9E9A8F" />
              <rect x="11" y="0" width="2" height="12" fill="#9E9A8F" />
            </svg>
          </div>
        </div>
      </div>
    </section>
  );
}
