import { useEffect, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Copy, Minus, Square, X } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';

/**
 * Custom BeatPie Hardware Desktop Titlebar (Tauri v2 only).
 * Renders null on Web / Mobile / PWA so browser layouts remain untouched.
 */
export function DesktopTitleBar() {
  const inTauri = isTauri();
  const projectName = useProjectStore((s) => s.projectName);
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    if (!inTauri) return;
    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;

    const syncMaximized = () => {
      void win
        .isMaximized()
        .then((val) => setIsMaximized(val))
        .catch(() => {});
    };

    syncMaximized();
    void win
      .onResized(() => {
        syncMaximized();
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      unlisten?.();
    };
  }, [inTauri]);

  if (!inTauri) return null;

  const handleMinimize = () => {
    void getCurrentWindow().minimize();
  };

  const handleToggleMaximize = () => {
    void getCurrentWindow()
      .toggleMaximize()
      .then(() => getCurrentWindow().isMaximized())
      .then((val) => setIsMaximized(val))
      .catch(() => {});
  };

  const handleClose = () => {
    void getCurrentWindow().close();
  };

  return (
    <div
      data-testid="desktop-titlebar"
      className="h-8 w-full bg-[#E2DFD7] border-b border-[#CBC7BC] flex items-center justify-between pl-3 pr-1.5 select-none shrink-0"
    >
      {/* Left: Hardware LED + Brand + Current Project Name (draggable) */}
      <div
        data-tauri-drag-region
        onDoubleClick={handleToggleMaximize}
        className="flex items-center gap-2 min-w-0 flex-1 h-full cursor-default"
      >
        <span
          data-tauri-drag-region
          className="w-2 h-2 rounded-full bg-[#FF4D00] shrink-0 shadow-[0_0_4px_rgba(255,77,0,0.45)]"
        />
        <span
          data-tauri-drag-region
          className="font-mono-tech text-[10px] font-extrabold tracking-[0.16em] text-[#1C1C1E] shrink-0"
        >
          BEATPIE STUDIO
        </span>
        {projectName && (
          <>
            <span
              data-tauri-drag-region
              className="text-[#9E9A8F] text-[10px] shrink-0"
            >
              /
            </span>
            <span
              data-tauri-drag-region
              className="text-[11px] font-semibold text-[#5C5A54] truncate"
            >
              {projectName}
            </span>
          </>
        )}
      </div>

      {/* Right: Industrial Hardware Window Controls */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          data-testid="win-minimize-btn"
          aria-label="Minimize"
          onClick={handleMinimize}
          className="w-8 h-6 rounded-md text-[#4E4C46] hover:bg-[#D5D2C9] hover:text-[#1C1C1E] active:bg-[#C8C4B8] flex items-center justify-center transition-colors cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" strokeWidth={2.4} />
        </button>

        <button
          type="button"
          data-testid="win-maximize-btn"
          aria-label={isMaximized ? 'Restore' : 'Maximize'}
          onClick={handleToggleMaximize}
          className="w-8 h-6 rounded-md text-[#4E4C46] hover:bg-[#D5D2C9] hover:text-[#1C1C1E] active:bg-[#C8C4B8] flex items-center justify-center transition-colors cursor-pointer"
        >
          {isMaximized ? (
            <Copy className="w-3 h-3 -scale-x-100" strokeWidth={2.3} />
          ) : (
            <Square className="w-3 h-3" strokeWidth={2.3} />
          )}
        </button>

        <button
          type="button"
          data-testid="win-close-btn"
          aria-label="Close"
          onClick={handleClose}
          className="w-8 h-6 rounded-md text-[#4E4C46] hover:bg-[#FF4D00] hover:text-[#F5F4F0] active:bg-[#CC3D00] flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" strokeWidth={2.5} />
        </button>
      </div>
    </div>
  );
}
