import type { LoopPattern, PlaybackMode, ProjectState, TimelineItem } from '../types/music';
import { LOOP_PALETTE } from './songTimeline';

export const PROJECT_STORAGE_KEY = 'beatpie-studio:project:v1';

function isValidLoopPattern(candidate: unknown): candidate is LoopPattern {
  if (typeof candidate !== 'object' || candidate === null) return false;
  const lp = candidate as Partial<LoopPattern>;
  return (
    typeof lp.id === 'string' &&
    typeof lp.label === 'string' &&
    typeof lp.color === 'string' &&
    (lp.beatsPerBar === 3 || lp.beatsPerBar === 4) &&
    (lp.keySignature === 'C' || lp.keySignature === 'F' || lp.keySignature === 'G') &&
    (lp.totalBars === 1 || lp.totalBars === 2 || lp.totalBars === 4 || lp.totalBars === 8) &&
    typeof lp.activeTrackId === 'string' &&
    Array.isArray(lp.tracks) &&
    lp.tracks.length > 0
  );
}

export function serializeProject(state: ProjectState): string {
  return JSON.stringify({
    projectName: state.projectName,
    bpm: state.bpm,
    beatsPerBar: state.beatsPerBar,
    keySignature: state.keySignature,
    totalBars: state.totalBars,
    activeTrackId: state.activeTrackId,
    tracks: state.tracks,
    playbackMode: state.playbackMode ?? 'loop',
    loops: state.loops,
    loopOrder: state.loopOrder,
    timeline: state.timeline,
    activeTimelineItemId: state.activeTimelineItemId,
    activeLoopId: state.activeLoopId,
  });
}

export function parseProjectJson(raw: string): ProjectState | null {
  try {
    const parsed = JSON.parse(raw) as Partial<ProjectState>;
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof parsed.bpm !== 'number' ||
      (parsed.keySignature !== 'C' &&
        parsed.keySignature !== 'F' &&
        parsed.keySignature !== 'G') ||
      (parsed.totalBars !== 1 &&
        parsed.totalBars !== 2 &&
        parsed.totalBars !== 4 &&
        parsed.totalBars !== 8) ||
      typeof parsed.activeTrackId !== 'string' ||
      !Array.isArray(parsed.tracks) ||
      parsed.tracks.length === 0
    ) {
      return null;
    }

    const bpm = Math.min(140, Math.max(60, Math.round(parsed.bpm)));
    const beatsPerBar = parsed.beatsPerBar === 3 ? 3 : 4;
    const playbackMode: PlaybackMode =
      parsed.playbackMode === 'song' ? 'song' : 'loop';

    // Validate modern loops + timeline if present
    let loops: Record<string, LoopPattern> | undefined;
    let loopOrder: string[] | undefined;
    let timeline: TimelineItem[] | undefined;
    let activeTimelineItemId: string | undefined;
    let activeLoopId: string | undefined;

    if (
      parsed.loops &&
      typeof parsed.loops === 'object' &&
      Array.isArray(parsed.timeline) &&
      parsed.timeline.length > 0
    ) {
      const validLoops: Record<string, LoopPattern> = {};
      for (const [id, lp] of Object.entries(parsed.loops)) {
        if (isValidLoopPattern(lp)) {
          validLoops[id] = lp;
        }
      }
      const validTimeline = parsed.timeline.filter(
        (item): item is TimelineItem =>
          typeof item === 'object' &&
          item !== null &&
          typeof item.id === 'string' &&
          typeof item.loopId === 'string' &&
          Boolean(validLoops[item.loopId])
      );

      if (validTimeline.length > 0) {
        loops = validLoops;
        timeline = validTimeline;
        const orderedIds = Array.isArray(parsed.loopOrder)
          ? parsed.loopOrder.filter((id) => Boolean(validLoops[id]))
          : [];
        for (const id of Object.keys(validLoops)) {
          if (!orderedIds.includes(id)) orderedIds.push(id);
        }
        loopOrder = orderedIds;

        const matchedItem =
          validTimeline.find((i) => i.id === parsed.activeTimelineItemId) ??
          validTimeline[0];
        activeTimelineItemId = matchedItem.id;
        activeLoopId = matchedItem.loopId;
      }
    }

    // Legacy migration: wrap top-level single loop into Loop A + 1-item timeline
    if (!loops || !timeline || !activeTimelineItemId || !activeLoopId) {
      const defaultLoopId = 'loop-a';
      const defaultItemId = 'tl-1';
      loops = {
        [defaultLoopId]: {
          id: defaultLoopId,
          label: 'A',
          color: LOOP_PALETTE[0],
          beatsPerBar,
          keySignature: parsed.keySignature,
          totalBars: parsed.totalBars,
          activeTrackId: parsed.activeTrackId,
          tracks: parsed.tracks,
        },
      };
      loopOrder = [defaultLoopId];
      timeline = [{ id: defaultItemId, loopId: defaultLoopId }];
      activeTimelineItemId = defaultItemId;
      activeLoopId = defaultLoopId;
    }

    const activeLoop = loops[activeLoopId];

    return {
      projectName:
        typeof parsed.projectName === 'string' && parsed.projectName.trim()
          ? parsed.projectName.trim()
          : undefined,
      bpm,
      beatsPerBar: activeLoop.beatsPerBar,
      keySignature: activeLoop.keySignature,
      totalBars: activeLoop.totalBars,
      activeTrackId: activeLoop.activeTrackId,
      tracks: activeLoop.tracks,
      playbackMode,
      loops,
      loopOrder,
      timeline,
      activeTimelineItemId,
      activeLoopId,
    };
  } catch {
    return null;
  }
}

export function saveProjectToStorage(state: ProjectState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(PROJECT_STORAGE_KEY, serializeProject(state));
  } catch {
    // Ignore quota errors
  }
}

export function loadProjectFromStorage(): ProjectState | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(PROJECT_STORAGE_KEY);
    if (!raw) return null;
    return parseProjectJson(raw);
  } catch {
    return null;
  }
}
