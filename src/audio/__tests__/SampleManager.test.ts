import { describe, expect, it, vi } from 'vitest';
import { getInstrumentConfig, INSTRUMENTS_CONFIG } from '../../config/instruments';
import {
  computeEnsembleGainScale,
  computePolyphonyGainScale,
  computeTriggerVelocity,
  getPercussionTriggerNote,
  isScaleDegreeInInstrumentRange,
  SampleManager,
  type SamplerLike,
} from '../SampleManager';

describe('SampleManager LRU, velocity attenuation, and percussion mapping', () => {
  it('enforces LRU cache limit (<= 5) and calls dispose() on the oldest unused sampler', async () => {
    const disposedIds: string[] = [];

    const manager = new SampleManager({
      maxCached: 5,
      createSampler: (config, onLoaded) => {
        const mockSampler: SamplerLike = {
          loaded: true,
          triggerAttackRelease: vi.fn(),
          dispose: vi.fn(() => {
            disposedIds.push(config.id);
          }),
        };
        onLoaded();
        return mockSampler;
      },
    });

    // Load 6 instruments sequentially with only the latest active
    const order = [
      'piano',
      'marimba',
      'glockenspiel',
      'guitar',
      'pizzicato',
      'flute',
    ] as const;

    for (const id of order) {
      await manager.loadInstrument(id, new Set([id]));
    }

    expect(manager.getCacheSize()).toBeLessThanOrEqual(5);
    expect(disposedIds).toEqual(['piano']);
    expect(manager.getCachedIds()).not.toContain('piano');
    expect(manager.getCachedIds()).toContain('flute');
  });

  it('attenuates chord velocity to 0.65 and maps normal/accent single notes accurately', () => {
    expect(computeTriggerVelocity(true, false)).toBe(0.65);
    expect(computeTriggerVelocity(true, true)).toBe(0.65);
    expect(computeTriggerVelocity(false, false)).toBe(0.85);
    expect(computeTriggerVelocity(false, true)).toBe(1.0);
  });

  it('scales stacked polyphony and multi-track ensembles smoothly to prevent clipping', () => {
    expect(computePolyphonyGainScale(1)).toBe(1.0);
    expect(computePolyphonyGainScale(4)).toBeLessThan(0.65);
    expect(computePolyphonyGainScale(6)).toBeGreaterThanOrEqual(0.42);

    expect(computeEnsembleGainScale(1)).toBe(1.0);
    expect(computeEnsembleGainScale(2)).toBe(1.0);
    expect(computeEnsembleGainScale(4)).toBeLessThan(0.85);
    expect(computeEnsembleGainScale(8)).toBeLessThan(0.65);
    expect(computeEnsembleGainScale(10)).toBeGreaterThanOrEqual(0.54);
  });

  it('maps drums & percussion degrees 1..4 to C3/D3/E3/F3 and ignores chords', async () => {
    expect(getPercussionTriggerNote(1)).toBe('C3');
    expect(getPercussionTriggerNote(2)).toBe('D3');
    expect(getPercussionTriggerNote(3)).toBe('E3');
    expect(getPercussionTriggerNote(4)).toBe('F3');

    const triggerSpy = vi.fn();
    const manager = new SampleManager({
      maxCached: 10,
      createSampler: (_config, onLoaded) => {
        onLoaded();
        return {
          loaded: true,
          triggerAttackRelease: triggerSpy,
          dispose: vi.fn(),
        };
      },
    });

    await manager.loadInstrument('drums', new Set(['drums']));
    await manager.loadInstrument('percussion', new Set(['drums', 'percussion']));

    expect(manager.triggerPercussion('drums', 1, 0, false)).toBe(true);
    expect(manager.triggerPercussion('percussion', 4, 0, true)).toBe(true);

    expect(triggerSpy).toHaveBeenNthCalledWith(1, 'C3', '4n', 0, 0.85);
    expect(triggerSpy).toHaveBeenNthCalledWith(2, 'F3', '4n', 0, 1.0);
  });

  it('safely skips playback without throwing when a sampler buffer is not yet loaded', () => {
    const manager = new SampleManager({
      maxCached: 10,
      createSampler: () => ({
        loaded: false,
        triggerAttackRelease: vi.fn(),
        dispose: vi.fn(),
      }),
    });

    void manager.loadInstrument('trumpet');
    expect(() => manager.triggerMelodic('trumpet', [60], 0.5)).not.toThrow();
    expect(manager.triggerMelodic('trumpet', [60], 0.5)).toBe(false);
  });

  it('configures all 10 instruments strictly with .mp3 samples and zero .ogg files', () => {
    expect(INSTRUMENTS_CONFIG.length).toBe(10);
    for (const inst of INSTRUMENTS_CONFIG) {
      expect(inst.baseUrl.startsWith('./samples/')).toBe(true);
      for (const file of Object.values(inst.urls)) {
        expect(file.endsWith('.mp3')).toBe(true);
        expect(file.endsWith('.ogg')).toBe(false);
      }
    }
  });

  it('locks flute playable scale degrees strictly to C4..C6 (grays out below C4 and above C6)', async () => {
    // In C Major with -1 octave playback offset:
    // degree 1 = C3 (48), degree 7 = B3 (59), degree 8 = C4 (60), degree 22 = C6 (84), degree 23 = D6 (86)
    expect(isScaleDegreeInInstrumentRange('flute', 'C', 1)).toBe(false); // C3 locked
    expect(isScaleDegreeInInstrumentRange('flute', 'C', 7)).toBe(false); // B3 locked
    expect(isScaleDegreeInInstrumentRange('flute', 'C', 8)).toBe(true); // C4 playable
    expect(isScaleDegreeInInstrumentRange('flute', 'C', 22)).toBe(true); // C6 playable
    expect(isScaleDegreeInInstrumentRange('flute', 'C', 23)).toBe(false); // D6 locked

    // Unrestricted instruments allow all degrees
    expect(isScaleDegreeInInstrumentRange('piano', 'C', 1)).toBe(true);
    expect(isScaleDegreeInInstrumentRange('marimba', 'C', 1)).toBe(true);

    // Verify flute config envelope & dense C4..C6 sample endpoints
    const fluteCfg = getInstrumentConfig('flute');
    expect(fluteCfg.attack).toBe(0.02);
    expect(fluteCfg.release).toBe(0.25);
    expect(fluteCfg.urls.C4).toBe('C4.mp3');
    expect(fluteCfg.urls.C6).toBe('C6.mp3');

    // Verify SampleManager triggers exact playable flute chord with 0.65 chord velocity
    const triggerSpy = vi.fn();
    const manager = new SampleManager({
      maxCached: 10,
      createSampler: (_config, onLoaded) => {
        onLoaded();
        return {
          loaded: true,
          triggerAttackRelease: triggerSpy,
          dispose: vi.fn(),
        };
      },
    });
    await manager.loadInstrument('flute', new Set(['flute']));
    manager.triggerMelodic('flute', [60, 64, 67], 0.5, 0, true, false);
    expect(triggerSpy).toHaveBeenCalledWith(['C4', 'E4', 'G4'], 0.5, 0, 0.65);
  });
});
