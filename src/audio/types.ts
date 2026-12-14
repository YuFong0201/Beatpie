import type { InstrumentType } from '../types/music';

/**
 * Abstract instrument voice bank interface (SOLID: DIP & LSP).
 */
export interface InstrumentVoiceBank {
  triggerMelodic(
    instrumentType: InstrumentType,
    midiNotes: number[],
    durationSec: number,
    time?: number,
    isChord?: boolean,
    accent?: boolean,
    volumeScale?: number
  ): void;

  triggerPercussion(
    instrumentType: InstrumentType,
    scaleDegree: number,
    time?: number,
    accent?: boolean,
    volumeScale?: number
  ): void;

  dispose(): void;
}

export interface VisualBeatEvent {
  trackId: string;
  barIndex: number;
  sliceIndex: number;
  isRest: boolean;
  hasNote: boolean;
  timelineItemId?: string;
  loopId?: string;
}

export interface PlayheadSnapshot {
  barIndex: number;
  barProgress: number; // 0..1 within current bar (0..360 deg)
  totalProgress: number; // 0..1 across active playback span (Loop in LOOP mode, Song in SONG mode)
  loopProgress?: number; // 0..1 within the currently playing Loop
  activeTimelineItemId?: string;
  activeLoopId?: string;
}

export type BeatTriggerListener = (event: VisualBeatEvent) => void;
export type PlayheadListener = (snapshot: PlayheadSnapshot) => void;
