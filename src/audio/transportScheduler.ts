import * as Tone from 'tone';
import {
  isPercussionType,
  type InstrumentType,
  type LoopPattern,
  type NoteBlock,
  type ProjectState,
} from '../types/music';
import {
  computeNoteDurationBeats,
  getNoteOrChordMidi,
  getSliceStartBeats,
} from '../utils/musicTheory';
import {
  locateBeatInSong,
  LOOP_PALETTE,
  resolveSongSegmentsFromProject,
  type TimelineSegment,
} from '../utils/songTimeline';
import {
  computeEnsembleGainScale,
  computePolyphonyGainScale,
  isScaleDegreeInInstrumentRange,
} from './SampleManager';
import type {
  BeatTriggerListener,
  InstrumentVoiceBank,
  PlayheadListener,
} from './types';

interface MelodicTriggerGroup {
  midiNotes: number[];
  durationBeats: number;
  isChord: boolean;
}

interface ScheduledSliceEvent {
  time: string;
  trackId: string;
  instrumentType: InstrumentType;
  barIndex: number;
  sliceIndex: number;
  isRest: boolean;
  accent: boolean;
  melodicGroups: MelodicTriggerGroup[];
  drumDegrees: number[];
  hasNote: boolean;
  volume: number;
  timelineItemId: string;
  loopId: string;
}

export function getInstrumentOctaveOffset(
  instrumentType: InstrumentType
): number {
  // Entire audible scale lowered by 1 octave (-1 for melodic, -2 for bass)
  return instrumentType === 'bass' ? -2 : -1;
}

export function resolveDrumDegree(
  instrumentType: InstrumentType,
  scaleDegree: number
): number {
  switch (instrumentType) {
    case 'kick':
      return 1;
    case 'snare':
      return 2;
    case 'clap':
      return 3;
    case 'shaker':
      return 4;
    default:
      return scaleDegree;
  }
}

function beatsToTicksTime(beats: number, ppq: number): string {
  return `${Math.max(0, Math.round(beats * ppq))}i`;
}

function buildActiveLoopSegment(state: ProjectState): {
  segments: TimelineSegment[];
  totalBeats: number;
} {
  const loop: LoopPattern =
    (state.activeLoopId && state.loops?.[state.activeLoopId]) || {
      id: state.activeLoopId ?? 'loop-a',
      label: 'A',
      color: LOOP_PALETTE[0],
      beatsPerBar: state.beatsPerBar,
      keySignature: state.keySignature,
      totalBars: state.totalBars,
      activeTrackId: state.activeTrackId,
      tracks: state.tracks,
    };
  const durationBeats = loop.totalBars * loop.beatsPerBar;
  return {
    segments: [
      {
        index: 0,
        itemId: state.activeTimelineItemId ?? 'tl-1',
        loopId: loop.id,
        loop,
        startBeat: 0,
        durationBeats,
        endBeat: durationBeats,
      },
    ],
    totalBeats: durationBeats,
  };
}

/**
 * TransportScheduler compiles either the active Loop (LOOP mode) or the entire
 * single-track Song Timeline (SONG mode) into beat/tick-aligned Tone.Part events.
 * Using Tone.Transport PPQ ticks guarantees seamless transitions across Loops
 * with different meters (3/4 & 4/4), bar counts (1..8), and keys (C/F/G) while
 * responding smoothly to live BPM changes.
 */
export class TransportScheduler {
  private voiceBank: InstrumentVoiceBank;
  private part: Tone.Part<ScheduledSliceEvent> | null = null;
  private playheadLoop: Tone.Loop | null = null;
  private beatListeners = new Set<BeatTriggerListener>();
  private playheadListeners = new Set<PlayheadListener>();
  private currentSegments: TimelineSegment[] = [];
  private currentTotalBeats = 8;

  constructor(voiceBank: InstrumentVoiceBank) {
    this.voiceBank = voiceBank;
  }

  setVoiceBank(voiceBank: InstrumentVoiceBank): void {
    this.voiceBank = voiceBank;
  }

  onBeatTrigger(listener: BeatTriggerListener): () => void {
    this.beatListeners.add(listener);
    return () => {
      this.beatListeners.delete(listener);
    };
  }

  onPlayheadUpdate(listener: PlayheadListener): () => void {
    this.playheadListeners.add(listener);
    return () => {
      this.playheadListeners.delete(listener);
    };
  }

  syncProject(state: ProjectState): void {
    const transport = Tone.getTransport();
    const ppq = transport.PPQ || 192;

    const compiled =
      state.playbackMode === 'song'
        ? resolveSongSegmentsFromProject(state)
        : buildActiveLoopSegment(state);

    this.currentSegments = compiled.segments;
    this.currentTotalBeats = Math.max(1, compiled.totalBeats);

    const loopEndTicks = beatsToTicksTime(this.currentTotalBeats, ppq);
    transport.bpm.value = state.bpm;
    transport.loop = true;
    transport.loopStart = 0;
    transport.loopEnd = loopEndTicks;

    const events: ScheduledSliceEvent[] = [];

    for (const seg of compiled.segments) {
      const loop = seg.loop;
      const activeTrackCount = loop.tracks.filter(
        (t) => !t.isMuted && Math.max(0, Math.min(1, t.volume ?? 1)) > 0
      ).length;
      const ensembleScale = computeEnsembleGainScale(activeTrackCount);

      for (const track of loop.tracks) {
        const trackVolume = Math.max(0, Math.min(1, track.volume ?? 1));
        if (track.isMuted || trackVolume <= 0) continue;
        const startBeats = getSliceStartBeats(track.slices);
        const octaveOffset = getInstrumentOctaveOffset(track.instrumentType);

        const notesByCell = new Map<string, NoteBlock[]>();
        for (const note of track.notes) {
          const key = `${note.barIndex}:${note.sliceIndex}`;
          const list = notesByCell.get(key) ?? [];
          list.push(note);
          notesByCell.set(key, list);
        }

        for (let barIndex = 0; barIndex < loop.totalBars; barIndex++) {
          for (let sliceIndex = 0; sliceIndex < track.slices.length; sliceIndex++) {
            const slice = track.slices[sliceIndex];
            const cellNotes = notesByCell.get(`${barIndex}:${sliceIndex}`) ?? [];
            const hasNote = !slice.isRest && cellNotes.length > 0;

            const melodicGroups: MelodicTriggerGroup[] = [];
            const drumSet = new Set<number>();

            if (hasNote) {
              if (isPercussionType(track.instrumentType)) {
                for (const note of cellNotes) {
                  drumSet.add(
                    resolveDrumDegree(track.instrumentType, note.scaleDegree)
                  );
                }
              } else {
                for (const note of cellNotes) {
                  if (
                    !isScaleDegreeInInstrumentRange(
                      track.instrumentType,
                      loop.keySignature,
                      note.scaleDegree
                    )
                  ) {
                    continue;
                  }
                  const pitches = getNoteOrChordMidi(
                    loop.keySignature,
                    note.scaleDegree,
                    note.isChord,
                    octaveOffset
                  );
                  const noteDurBeats = computeNoteDurationBeats(
                    track.slices,
                    loop.totalBars,
                    barIndex,
                    sliceIndex,
                    note.spanSlices ?? 1
                  );
                  melodicGroups.push({
                    midiNotes: pitches,
                    durationBeats: noteDurBeats,
                    isChord: note.isChord,
                  });
                }
              }
            }

            const absBeat =
              seg.startBeat +
              barIndex * loop.beatsPerBar +
              (startBeats[sliceIndex] ?? 0);

            const polyphonyScale =
              melodicGroups.length > 1
                ? computePolyphonyGainScale(melodicGroups.length)
                : 1.0;

            events.push({
              time: beatsToTicksTime(absBeat, ppq),
              trackId: track.id,
              instrumentType: track.instrumentType,
              barIndex,
              sliceIndex,
              isRest: slice.isRest,
              accent: slice.accent,
              melodicGroups,
              drumDegrees: Array.from(drumSet),
              hasNote: melodicGroups.length > 0 || drumSet.size > 0,
              volume: trackVolume * ensembleScale * polyphonyScale,
              timelineItemId: seg.itemId,
              loopId: seg.loopId,
            });
          }
        }
      }
    }

    if (this.part) {
      this.part.dispose();
      this.part = null;
    }

    this.part = new Tone.Part<ScheduledSliceEvent>((time, event) => {
      if (event.hasNote) {
        if (isPercussionType(event.instrumentType)) {
          for (const deg of event.drumDegrees) {
            this.voiceBank.triggerPercussion(
              event.instrumentType,
              deg,
              time,
              event.accent,
              event.volume
            );
          }
        } else if (event.melodicGroups.length > 0) {
          const beatSec = 60 / Tone.getTransport().bpm.value;
          // 2.8ms micro-stagger spreads aligned digital transient spikes across stacked polyphonic notes
          const microStaggerSec = event.melodicGroups.length > 1 ? 0.0028 : 0;
          event.melodicGroups.forEach((group, idx) => {
            this.voiceBank.triggerMelodic(
              event.instrumentType,
              group.midiNotes,
              group.durationBeats * beatSec,
              time + idx * microStaggerSec,
              group.isChord,
              event.accent,
              event.volume
            );
          });
        }
      }

      Tone.getDraw().schedule(() => {
        for (const listener of this.beatListeners) {
          listener({
            trackId: event.trackId,
            barIndex: event.barIndex,
            sliceIndex: event.sliceIndex,
            isRest: event.isRest,
            hasNote: event.hasNote,
            timelineItemId: event.timelineItemId,
            loopId: event.loopId,
          });
        }
      }, time);
    }, events);

    this.part.loop = true;
    this.part.loopStart = 0;
    this.part.loopEnd = loopEndTicks;
    this.part.start(0);

    this.ensurePlayheadLoop();
  }

  private emitSnapshotForRatio(ratio: number): void {
    const clamped = Number.isFinite(ratio) ? ((ratio % 1) + 1) % 1 : 0;
    const currentBeat = clamped * this.currentTotalBeats;
    const loc = locateBeatInSong(
      currentBeat,
      this.currentSegments,
      this.currentTotalBeats
    );

    const snapshot = loc
      ? {
          barIndex: loc.barIndex,
          barProgress: loc.barProgress,
          totalProgress: clamped,
          loopProgress: loc.loopProgress,
          activeTimelineItemId: loc.itemId,
          activeLoopId: loc.loopId,
        }
      : {
          barIndex: 0,
          barProgress: 0,
          totalProgress: clamped,
          loopProgress: clamped,
        };

    for (const listener of this.playheadListeners) {
      listener(snapshot);
    }
  }

  private ensurePlayheadLoop(): void {
    if (this.playheadLoop) {
      if (this.playheadLoop.state !== 'started') {
        this.playheadLoop.start(0);
      }
      return;
    }

    this.playheadLoop = new Tone.Loop((time) => {
      Tone.getDraw().schedule(() => {
        const transport = Tone.getTransport();
        if (transport.state !== 'started') return;
        this.emitSnapshotForRatio(transport.progress);
      }, time);
    }, '64n');

    this.playheadLoop.start(0);
  }

  seekToProgress(ratio: number, totalBars?: number, beatsPerBar?: number): void {
    const clamped = Math.max(0, Math.min(0.9999, ratio));
    const transport = Tone.getTransport();
    const totalBeats =
      this.currentSegments.length > 0
        ? this.currentTotalBeats
        : Math.max(1, (totalBars ?? 2) * (beatsPerBar ?? 4));
    const targetSeconds = (clamped * totalBeats * 60) / transport.bpm.value;
    transport.seconds = targetSeconds;
    this.emitSnapshotForRatio(clamped);
  }

  resetPlayheadVisuals(): void {
    const first = this.currentSegments[0];
    for (const listener of this.playheadListeners) {
      listener({
        barIndex: 0,
        barProgress: 0,
        totalProgress: 0,
        loopProgress: 0,
        activeTimelineItemId: first?.itemId,
        activeLoopId: first?.loopId,
      });
    }
  }

  dispose(): void {
    this.part?.dispose();
    this.part = null;
    this.playheadLoop?.dispose();
    this.playheadLoop = null;
  }
}
