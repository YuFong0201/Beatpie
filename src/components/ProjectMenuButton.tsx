import { useEffect, useRef, useState } from 'react';
import { audioEngine } from '../audio/audioEngine';
import {
  exportProjectToMp3Blob,
  exportProjectToWavBlob,
} from '../audio/wavExporter';
import { useI18n } from '../i18n/useI18n';
import {
  selectProjectStateSnapshot,
  useProjectStore,
} from '../store/useProjectStore';
import {
  BEATPIE_FILE_EXT,
  decodeBeatPieFile,
  encodeBeatPieFile,
  sanitizeProjectFilename,
  triggerFileDownload,
  type DecodedBeatPieProject,
} from '../utils/beatpieFile';

/**
 * Custom hand-drawn industrial synthesizer memory cartridge / save SVG icon.
 * Zero third-party icon library usage.
 */
function CustomSaveIcon({ busy }: { busy: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`w-5 h-5 shrink-0 ${busy ? 'animate-pulse' : ''}`}
      fill="none"
      aria-hidden="true"
    >
      {/* Chamfered cartridge body */}
      <path
        d="M4.5 3.5 H16.5 L20.5 7.5 V19.5 C20.5 20.05 20.05 20.5 19.5 20.5 H4.5 C3.95 20.5 3.5 20.05 3.5 19.5 V4.5 C3.5 3.95 3.95 3.5 4.5 3.5 Z"
        stroke="#1C1C1E"
        strokeWidth="1.9"
        strokeLinejoin="round"
        fill="#F5F4F0"
      />
      {/* Top metal shutter recess */}
      <rect
        x="7.5"
        y="3.5"
        width="7.5"
        height="5.2"
        rx="0.8"
        stroke="#1C1C1E"
        strokeWidth="1.6"
        fill="#DCD9D0"
      />
      {/* Shutter slot line */}
      <line
        x1="12.8"
        y1="5"
        x2="12.8"
        y2="7.2"
        stroke="#1C1C1E"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      {/* Lower label bay */}
      <rect
        x="6.5"
        y="12.5"
        width="11"
        height="8"
        rx="1.2"
        stroke="#1C1C1E"
        strokeWidth="1.6"
        fill="#EAE8E3"
      />
      {/* Safety orange LED indicator */}
      <circle cx="9.2" cy="16.5" r="1.45" fill="#FF4D00" />
      {/* Micro data line */}
      <line
        x1="12.2"
        y1="16.5"
        x2="15.2"
        y2="16.5"
        stroke="#1C1C1E"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function hasUnsavedMusicalContent(): boolean {
  const s = useProjectStore.getState();
  if (s.timeline.length > 1) return true;
  for (const loop of Object.values(s.loops)) {
    if (loop.tracks.length > 1) return true;
    for (const track of loop.tracks) {
      if (track.notes.length > 0) return true;
    }
  }
  return false;
}

type PendingAction =
  | { type: 'load'; decoded: DecodedBeatPieProject }
  | { type: 'reset' };

/**
 * Unified Project & Export Hardware Menu:
 * - Hand-crafted Save SVG keycap
 * - Save (.beatpie binary archive with student naming modal)
 * - Open (.beatpie with cross-platform file picker + overwrite confirmation)
 * - New blank project (with overwrite confirmation)
 * - Export full song as MP3 (192kbps) or lossless WAV
 */
export function ProjectMenuButton() {
  const { t } = useI18n();
  const projectName = useProjectStore((s) => s.projectName);
  const setProjectName = useProjectStore((s) => s.setProjectName);
  const loadProject = useProjectStore((s) => s.loadProject);
  const resetProject = useProjectStore((s) => s.resetProject);
  const setIsPlaying = useProjectStore((s) => s.setIsPlaying);

  const [menuOpen, setMenuOpen] = useState(false);
  const [exportStatus, setExportStatus] = useState<'wav' | 'mp3' | 'save' | null>(
    null
  );
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [draftName, setDraftName] = useState(projectName);
  const [pendingConfirm, setPendingConfirm] = useState<PendingAction | null>(
    null
  );
  const [feedbackMsg, setFeedbackMsg] = useState<{
    kind: 'error' | 'info';
    text: string;
  } | null>(null);

  const boxRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [menuOpen]);

  useEffect(() => {
    if (!feedbackMsg) return;
    const timer = window.setTimeout(() => setFeedbackMsg(null), 3600);
    return () => window.clearTimeout(timer);
  }, [feedbackMsg]);

  useEffect(() => {
    if (saveModalOpen) {
      setDraftName(useProjectStore.getState().projectName);
      requestAnimationFrame(() => {
        nameInputRef.current?.focus();
        nameInputRef.current?.select();
      });
    }
  }, [saveModalOpen]);

  const stopPlaybackBeforeProjectChange = () => {
    audioEngine.stopTransport();
    setIsPlaying(false);
  };

  const handleConfirmSave = async () => {
    if (exportStatus) return;
    setExportStatus('save');
    try {
      const safeName = sanitizeProjectFilename(draftName);
      setProjectName(safeName);
      const snapshot = {
        ...selectProjectStateSnapshot(useProjectStore.getState()),
        projectName: safeName,
      };
      const blob = await encodeBeatPieFile(snapshot, safeName);
      triggerFileDownload(blob, `${safeName}${BEATPIE_FILE_EXT}`);
      setSaveModalOpen(false);
      setFeedbackMsg({
        kind: 'info',
        text: t.project.toastSaved(`${safeName}${BEATPIE_FILE_EXT}`),
      });
    } catch {
      setFeedbackMsg({ kind: 'error', text: t.project.toastSaveError });
    } finally {
      setExportStatus(null);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const decoded = await decodeBeatPieFile(buffer);
      if (hasUnsavedMusicalContent()) {
        setPendingConfirm({ type: 'load', decoded });
      } else {
        stopPlaybackBeforeProjectChange();
        loadProject(decoded.project, decoded.projectName);
        setFeedbackMsg({
          kind: 'info',
          text: t.project.toastLoaded(decoded.projectName),
        });
      }
    } catch (err) {
      setFeedbackMsg({
        kind: 'error',
        text: err instanceof Error ? err.message : t.project.toastLoadError,
      });
    }
  };

  const handleRequestNewProject = () => {
    setMenuOpen(false);
    if (hasUnsavedMusicalContent()) {
      setPendingConfirm({ type: 'reset' });
    } else {
      stopPlaybackBeforeProjectChange();
      resetProject();
      setFeedbackMsg({ kind: 'info', text: t.project.toastReset });
    }
  };

  const handleConfirmOverwrite = () => {
    if (!pendingConfirm) return;
    stopPlaybackBeforeProjectChange();
    if (pendingConfirm.type === 'load') {
      loadProject(
        pendingConfirm.decoded.project,
        pendingConfirm.decoded.projectName
      );
      setFeedbackMsg({
        kind: 'info',
        text: t.project.toastLoaded(pendingConfirm.decoded.projectName),
      });
    } else {
      resetProject();
      setFeedbackMsg({ kind: 'info', text: t.project.toastReset });
    }
    setPendingConfirm(null);
  };

  const handleExportAudio = async (format: 'wav' | 'mp3') => {
    if (exportStatus) return;
    setMenuOpen(false);
    setExportStatus(format);
    try {
      const snapshot = selectProjectStateSnapshot(useProjectStore.getState());
      const safeName = sanitizeProjectFilename(
        snapshot.projectName ?? t.project.defaultProjectName
      );
      const blob =
        format === 'mp3'
          ? await exportProjectToMp3Blob(snapshot)
          : await exportProjectToWavBlob(snapshot);
      triggerFileDownload(blob, `${safeName}.${format}`);
      setFeedbackMsg({
        kind: 'info',
        text: t.project.toastExported(
          format.toUpperCase(),
          `${safeName}.${format}`
        ),
      });
    } catch {
      setFeedbackMsg({
        kind: 'error',
        text: t.project.toastExportError(format.toUpperCase()),
      });
    } finally {
      setExportStatus(null);
    }
  };

  return (
    <div ref={boxRef} className="relative">
      {/* Hidden cross-platform file picker (no restrictive accept so iOS/iPadOS Files app never greys out .beatpie) */}
      <input
        ref={fileInputRef}
        data-testid="project-file-input"
        type="file"
        onChange={(e) => void handleFileSelected(e)}
        className="hidden"
      />

      {/* Icon-only custom Save SVG keycap */}
      <button
        type="button"
        data-testid="project-menu-btn"
        data-pressed={menuOpen ? 'true' : 'false'}
        disabled={exportStatus !== null}
        title={t.project.menuTitle}
        aria-label={t.project.menuTitle}
        onPointerDown={(e) => {
          e.preventDefault();
          setMenuOpen((prev) => !prev);
        }}
        className="op-keycap w-11 h-11 rounded-xl flex items-center justify-center text-[#1C1C1E] cursor-pointer disabled:opacity-60"
      >
        <CustomSaveIcon busy={exportStatus !== null} />
      </button>

      {/* Hardware Dropdown Menu */}
      {menuOpen && (
        <div
          data-testid="project-menu-popover"
          className="absolute right-0 top-13 z-50 w-64 rounded-2xl bg-[#EAE8E3] border-2 border-[#1C1C1E] shadow-[0_12px_32px_rgba(28,28,30,0.25)] p-2 flex flex-col gap-1.5"
        >
          <div className="px-2 pt-1 pb-0.5 flex items-center justify-between">
            <span className="font-mono-tech text-[10px] font-extrabold tracking-widest text-[#7A776E]">
              {t.project.sectionProject}
            </span>
            <span className="font-mono-tech text-[10px] font-bold text-[#1C1C1E] truncate max-w-[130px]">
              {projectName}
            </span>
          </div>

          <button
            type="button"
            data-testid="menu-save-project-btn"
            onPointerDown={(e) => {
              e.preventDefault();
              setMenuOpen(false);
              setSaveModalOpen(true);
            }}
            className="w-full h-10 px-3 rounded-xl bg-[#1C1C1E] text-[#F5F4F0] hover:bg-[#2C2C30] flex items-center justify-between text-xs font-bold cursor-pointer transition-colors"
          >
            <span>{t.project.saveProject}</span>
            <span className="font-mono-tech text-[10px] text-[#FF4D00]">
              .beatpie
            </span>
          </button>

          <button
            type="button"
            data-testid="menu-open-project-btn"
            onClick={() => {
              setMenuOpen(false);
              fileInputRef.current?.click();
            }}
            className="w-full h-10 px-3 rounded-xl bg-[#F5F4F0] hover:bg-[#DCD9D0] text-[#1C1C1E] border border-[#CBC7BC] flex items-center justify-between text-xs font-bold cursor-pointer transition-colors"
          >
            <span>{t.project.openProject}</span>
            <span className="font-mono-tech text-[10px] text-[#6E6B63]">
              {t.project.importTag}
            </span>
          </button>

          <button
            type="button"
            data-testid="menu-new-project-btn"
            onPointerDown={(e) => {
              e.preventDefault();
              handleRequestNewProject();
            }}
            className="w-full h-9 px-3 rounded-xl bg-transparent hover:bg-[#DCD9D0] text-[#5C5952] flex items-center justify-between text-xs font-bold cursor-pointer transition-colors"
          >
            <span>{t.project.newProject}</span>
            <span className="font-mono-tech text-[10px] text-[#8C887E]">
              {t.project.resetTag}
            </span>
          </button>

          <div className="h-px bg-[#CBC7BC] my-0.5" />

          <div className="px-2 pt-0.5 font-mono-tech text-[10px] font-extrabold tracking-widest text-[#7A776E]">
            {t.project.sectionExport}
          </div>

          <button
            type="button"
            data-testid="export-mp3-btn"
            onPointerDown={(e) => {
              e.preventDefault();
              void handleExportAudio('mp3');
            }}
            className="w-full h-10 px-3 rounded-xl bg-[#F5F4F0] hover:bg-[#DCD9D0] text-[#1C1C1E] border border-[#CBC7BC] flex items-center justify-between text-xs font-bold cursor-pointer transition-colors"
          >
            <span>{t.project.exportMp3}</span>
            <span className="font-mono-tech text-[10px] font-extrabold text-[#FF4D00]">
              {t.project.exportMp3Tag}
            </span>
          </button>

          <button
            type="button"
            data-testid="export-wav-btn"
            onPointerDown={(e) => {
              e.preventDefault();
              void handleExportAudio('wav');
            }}
            className="w-full h-10 px-3 rounded-xl bg-[#F5F4F0] hover:bg-[#DCD9D0] text-[#1C1C1E] border border-[#CBC7BC] flex items-center justify-between text-xs font-bold cursor-pointer transition-colors"
          >
            <span>{t.project.exportWav}</span>
            <span className="font-mono-tech text-[10px] text-[#6E6B63]">
              {t.project.exportWavTag}
            </span>
          </button>
        </div>
      )}

      {/* Toast Feedback Banner */}
      {feedbackMsg && (
        <div
          data-testid="project-feedback-toast"
          className={`fixed top-16 right-6 z-50 px-4 py-2.5 rounded-xl border-2 shadow-lg text-xs font-bold flex items-center gap-2 ${
            feedbackMsg.kind === 'error'
              ? 'bg-[#C9413A] text-[#F5F4F0] border-[#8E2520]'
              : 'bg-[#1C1C1E] text-[#F5F4F0] border-[#3E3E44]'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              feedbackMsg.kind === 'error' ? 'bg-[#FFF5E8]' : 'bg-[#FF4D00]'
            }`}
          />
          <span>{feedbackMsg.text}</span>
        </div>
      )}

      {/* Save Project Naming Modal */}
      {saveModalOpen && (
        <div
          data-testid="save-project-modal"
          className="fixed inset-0 z-50 bg-[#1C1C1E]/55 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#EAE8E3] border-2 border-[#1C1C1E] shadow-[0_20px_50px_rgba(28,28,30,0.35)] overflow-hidden">
            <div className="bg-[#1C1C1E] px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FF4D00]" />
                <span className="text-sm font-extrabold text-[#F5F4F0] tracking-wide">
                  {t.project.saveModalTitle}
                </span>
              </div>
              <span className="font-mono-tech text-[10px] font-bold text-[#A8A498]">
                .beatpie
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleConfirmSave();
              }}
              className="p-4 flex flex-col gap-3"
            >
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-bold text-[#4E4C46]">
                  {t.project.saveModalPrompt}
                </span>
                <input
                  ref={nameInputRef}
                  data-testid="project-name-input"
                  type="text"
                  value={draftName}
                  maxLength={64}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder={t.project.defaultProjectName}
                  className="h-11 px-3 rounded-xl bg-[#F5F4F0] border-2 border-[#B8B4A8] focus:border-[#FF4D00] focus:outline-none text-sm font-bold text-[#1C1C1E] select-text"
                />
              </label>

              <div className="op-recessed rounded-lg px-3 py-2 flex items-center justify-between">
                <span className="text-[11px] font-bold text-[#6E6B63]">
                  {t.project.filenamePreview}
                </span>
                <span className="font-mono-tech text-xs font-extrabold text-[#1C1C1E] truncate max-w-[210px]">
                  {sanitizeProjectFilename(draftName)}
                  {BEATPIE_FILE_EXT}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSaveModalOpen(false)}
                  className="op-keycap h-11 px-4 rounded-xl text-xs font-bold text-[#1C1C1E] cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  data-testid="confirm-save-project-btn"
                  disabled={exportStatus === 'save'}
                  className="op-keycap-orange h-11 px-5 rounded-xl text-xs font-extrabold text-[#F5F4F0] cursor-pointer disabled:opacity-60"
                >
                  {exportStatus === 'save'
                    ? t.project.saving
                    : t.project.confirmSave}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Overwrite Confirmation Modal (Import / New Project safeguard) */}
      {pendingConfirm && (
        <div
          data-testid="confirm-overwrite-modal"
          className="fixed inset-0 z-50 bg-[#1C1C1E]/55 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#EAE8E3] border-2 border-[#1C1C1E] shadow-[0_20px_50px_rgba(28,28,30,0.35)] overflow-hidden">
            <div className="bg-[#1C1C1E] px-4 py-3 flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FF4D00]" />
              <span className="text-sm font-extrabold text-[#F5F4F0]">
                {pendingConfirm.type === 'load'
                  ? t.project.confirmLoadTitle
                  : t.project.confirmNewTitle}
              </span>
            </div>

            <div className="p-4 flex flex-col gap-4">
              <p className="text-xs font-bold text-[#4E4C46] leading-relaxed">
                {pendingConfirm.type === 'load'
                  ? t.project.confirmLoadBody(pendingConfirm.decoded.projectName)
                  : t.project.confirmNewBody}
              </p>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  data-testid="cancel-overwrite-btn"
                  onClick={() => setPendingConfirm(null)}
                  className="op-keycap h-11 px-4 rounded-xl text-xs font-bold text-[#1C1C1E] cursor-pointer"
                >
                  {t.project.confirmCancel}
                </button>
                <button
                  type="button"
                  data-testid="confirm-overwrite-btn"
                  onClick={handleConfirmOverwrite}
                  className="op-keycap-orange h-11 px-5 rounded-xl text-xs font-extrabold text-[#F5F4F0] cursor-pointer"
                >
                  {pendingConfirm.type === 'load'
                    ? t.project.confirmLoadBtn
                    : t.project.confirmNewBtn}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
