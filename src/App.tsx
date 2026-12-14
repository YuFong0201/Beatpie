import { useEffect, useRef, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { audioEngine } from './audio/audioEngine';
import { ConcentricRhythmPie } from './components/ConcentricRhythmPie';
import { DesktopTitleBar } from './components/DesktopTitleBar';
import { DynamicPianoRoll } from './components/DynamicPianoRoll';
import { SongTimelineStrip } from './components/SongTimelineStrip';
import { StartOverlay } from './components/StartOverlay';
import { TopControlBar } from './components/TopControlBar';
import { useMobilePortrait } from './hooks/useMobilePortrait';
import { useI18n } from './i18n/useI18n';
import {
  selectProjectStateSnapshot,
  useProjectStore,
} from './store/useProjectStore';
import { decodeBeatPieFile } from './utils/beatpieFile';
import { saveProjectToStorage } from './utils/projectStorage';

interface LaunchQueueFileHandle {
  getFile: () => Promise<File>;
}

interface LaunchParamsLike {
  files?: LaunchQueueFileHandle[];
}

interface WindowWithLaunchQueue extends Window {
  launchQueue?: {
    setConsumer: (consumer: (params: LaunchParamsLike) => void) => void;
  };
}

function ChassisScrew({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 14 14"
      className={`w-3 h-3 pointer-events-none select-none opacity-45 ${className}`}
      aria-hidden="true"
    >
      <circle
        cx="7"
        cy="7"
        r="5.5"
        fill="#DCD9D0"
        stroke="#9E9A8F"
        strokeWidth="1"
      />
      <path
        d="M4.5 7 H9.5 M7 4.5 V9.5"
        stroke="#6E6B63"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function App() {
  const { t } = useI18n();
  const inTauri = isTauri();
  const isMobilePortrait = useMobilePortrait();
  const [mobileTab, setMobileTab] = useState<'pie' | 'roll'>('pie');
  const setTimelineExpanded = useProjectStore((s) => s.setTimelineExpanded);

  const projectName = useProjectStore((s) => s.projectName);
  const bpm = useProjectStore((s) => s.bpm);
  const beatsPerBar = useProjectStore((s) => s.beatsPerBar);
  const keySignature = useProjectStore((s) => s.keySignature);
  const totalBars = useProjectStore((s) => s.totalBars);
  const activeTrackId = useProjectStore((s) => s.activeTrackId);
  const tracks = useProjectStore((s) => s.tracks);
  const playbackMode = useProjectStore((s) => s.playbackMode);
  const loops = useProjectStore((s) => s.loops);
  const loopOrder = useProjectStore((s) => s.loopOrder);
  const timeline = useProjectStore((s) => s.timeline);
  const activeTimelineItemId = useProjectStore((s) => s.activeTimelineItemId);
  const activeLoopId = useProjectStore((s) => s.activeLoopId);
  const isAudioUnlocked = useProjectStore((s) => s.isAudioUnlocked);
  const setIsAudioUnlocked = useProjectStore((s) => s.setIsAudioUnlocked);

  // Seamlessly unlock Web AudioContext on the very first user gesture anywhere in the app
  useEffect(() => {
    if (isAudioUnlocked) return;
    const unlockOnce = () => {
      void audioEngine.unlock().then(() => {
        setIsAudioUnlocked(true);
      });
    };
    window.addEventListener('pointerdown', unlockOnce, {
      once: true,
      capture: true,
    });
    window.addEventListener('keydown', unlockOnce, {
      once: true,
      capture: true,
    });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce, { capture: true });
      window.removeEventListener('keydown', unlockOnce, { capture: true });
    };
  }, [isAudioUnlocked, setIsAudioUnlocked]);

  // Handle double-clicking a `.beatpie` file via PWA File Handling API (`launchQueue`)
  useEffect(() => {
    const win = window as WindowWithLaunchQueue;
    if (!win.launchQueue?.setConsumer) return;
    win.launchQueue.setConsumer((params) => {
      const handle = params.files?.[0];
      if (!handle) return;
      void handle
        .getFile()
        .then((file) => file.arrayBuffer())
        .then((buf) => decodeBeatPieFile(buf))
        .then((decoded) => {
          audioEngine.stopTransport();
          const store = useProjectStore.getState();
          store.setIsPlaying(false);
          store.loadProject(decoded.project, decoded.projectName);
        })
        .catch(() => {
          // Ignore malformed external file launches safely
        });
    });
  }, []);

  // Globally disable browser/Tauri native context menu across the entire app
  useEffect(() => {
    const preventContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          (target.tagName === 'INPUT' &&
            (target as HTMLInputElement).type === 'text'))
      ) {
        return;
      }
      e.preventDefault();
    };
    document.addEventListener('contextmenu', preventContextMenu);
    return () =>
      document.removeEventListener('contextmenu', preventContextMenu);
  }, []);

  useEffect(() => {
    saveProjectToStorage(selectProjectStateSnapshot(useProjectStore.getState()));
  }, [
    projectName,
    bpm,
    beatsPerBar,
    keySignature,
    totalBars,
    activeTrackId,
    tracks,
    playbackMode,
    loops,
    loopOrder,
    timeline,
    activeTimelineItemId,
    activeLoopId,
  ]);

  const loopSyncKey = playbackMode === 'loop' ? activeLoopId : null;
  useEffect(() => {
    if (!isAudioUnlocked) return;
    audioEngine.syncProject(selectProjectStateSnapshot(useProjectStore.getState()));
  }, [bpm, playbackMode, loops, timeline, loopSyncKey, isAudioUnlocked]);

  // In SONG mode, automatically follow the currently playing (or scrubbed) Loop
  // so the Concentric Rhythm Pie, Piano Roll, OLED readout, and Timeline stay 100% synced
  const lastEmittedItemRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    return audioEngine.onPlayheadUpdate((snapshot) => {
      const s = useProjectStore.getState();
      if (s.playbackMode !== 'song' || !snapshot.activeTimelineItemId) return;

      const changedSegment =
        snapshot.activeTimelineItemId !== lastEmittedItemRef.current;
      lastEmittedItemRef.current = snapshot.activeTimelineItemId;

      if (
        (s.isPlaying || changedSegment) &&
        snapshot.activeTimelineItemId !== s.activeTimelineItemId
      ) {
        s.selectTimelineItem(snapshot.activeTimelineItemId);
      }
    });
  }, []);

  // Auto-collapse song timeline on mobile portrait to maximize vertical editing space
  const didInitMobileCollapseRef = useRef(false);
  useEffect(() => {
    if (isMobilePortrait && !didInitMobileCollapseRef.current) {
      didInitMobileCollapseRef.current = true;
      setTimelineExpanded(false);
    }
  }, [isMobilePortrait, setTimelineExpanded]);

  return (
    <div
      data-testid="hardware-chassis"
      data-layout={isMobilePortrait ? 'mobile-portrait' : 'landscape'}
      className={`op-chassis relative w-screen h-dvh flex flex-col select-none overflow-hidden ${
        inTauri ? 'ring-1 ring-inset ring-[#B8B4A8]' : ''
      }`}
    >
      {/* Minimalist industrial chassis corner screws (hidden on narrow mobile portrait) */}
      {!isMobilePortrait && (
        <>
          <ChassisScrew
            className={`fixed left-1.5 z-30 ${inTauri ? 'top-[38px]' : 'top-1.5'}`}
          />
          <ChassisScrew
            className={`fixed right-1.5 z-30 ${inTauri ? 'top-[38px]' : 'top-1.5'}`}
          />
          <ChassisScrew className="fixed bottom-1.5 left-1.5 z-30" />
          <ChassisScrew className="fixed bottom-1.5 right-1.5 z-30" />
        </>
      )}

      <StartOverlay />
      <DesktopTitleBar />
      <TopControlBar />
      <SongTimelineStrip />

      {/* Integrated dual recessed hardware bays:
          - Desktop / Tablet / Landscape Phone: original 5:7 side-by-side layout (untouched)
          - Mobile Portrait: full-height tabbed workbench with bottom thumb switch */}
      {isMobilePortrait ? (
        <>
          <main className="flex-1 flex flex-col px-2 py-1.5 overflow-hidden min-h-0">
            <div
              className={
                mobileTab === 'pie' ? 'flex-1 flex flex-col min-h-0' : 'hidden'
              }
            >
              <ConcentricRhythmPie />
            </div>
            <div
              className={
                mobileTab === 'roll' ? 'flex-1 flex flex-col min-h-0' : 'hidden'
              }
            >
              <DynamicPianoRoll />
            </div>
          </main>

          {/* Mobile Portrait Bottom Thumb Workbench Switcher (safe-area aware) */}
          <nav
            data-testid="mobile-workbench-tabs"
            className="op-chassis border-t border-[#CBC7BC] px-3 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] shrink-0"
          >
            <div className="relative grid grid-cols-2 p-1 rounded-xl bg-[#CECAC0] shadow-[inset_0_1px_3px_rgba(28,28,30,0.16)]">
              <div
                aria-hidden="true"
                style={{
                  width: 'calc(50% - 4px)',
                  transform: `translateX(${mobileTab === 'roll' ? '100%' : '0%'})`,
                  transition: 'transform 300ms cubic-bezier(0.34, 1.48, 0.64, 1)',
                }}
                className="pointer-events-none absolute top-1 bottom-1 left-1 rounded-lg bg-[#1C1C1E] shadow-sm"
              />
              {(['pie', 'roll'] as const).map((tab) => {
                const isActive = mobileTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    data-testid={`mobile-tab-${tab}`}
                    data-active={isActive ? 'true' : 'false'}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setMobileTab(tab);
                    }}
                    className={`relative z-10 h-10 rounded-lg text-xs font-extrabold tracking-wide flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                      isActive ? 'text-[#F5F4F0]' : 'text-[#4E4C46]'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isActive ? 'bg-[#FF4D00]' : 'bg-[#9E9A8F]'
                      }`}
                    />
                    <span>
                      {tab === 'pie' ? t.mobile.tabPie : t.mobile.tabRoll}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>
        </>
      ) : (
        <main className="flex-1 grid grid-cols-12 gap-2.5 px-3 pb-3 pt-2 overflow-hidden min-h-0">
          <div className="col-span-5 flex flex-col min-h-0">
            <ConcentricRhythmPie />
          </div>
          <div className="col-span-7 flex flex-col min-h-0">
            <DynamicPianoRoll />
          </div>
        </main>
      )}
    </div>
  );
}

export default App;
