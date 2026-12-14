import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Settings } from 'lucide-react';
import { LOCALE_OPTIONS } from '../i18n/types';
import { useI18n } from '../i18n/useI18n';

const APP_VERSION = 'v1.0.0';
const APP_UPDATED_AT = '2026-12-11';
const COPYRIGHT_TEXT = '© 2026 奇老師的資源教室. All rights reserved.';
const FEEDBACK_URL =
  'https://yufong0201.github.io/Support-Classroom/feedback.html';

/**
 * Icon-only Hardware Settings Button (Gear icon) positioned beside Save:
 * - Language switcher (8 locales: zh-TW, en, zh-CN, ja, ko, fr, es, ru)
 * - Concise "About BEATPIE" section (version, updated date, copyright, bug report link)
 */
export function SettingsMenuButton() {
  const { locale, setLocale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        data-testid="settings-menu-btn"
        data-pressed={open ? 'true' : 'false'}
        title={t.settings.title}
        aria-label={t.settings.title}
        onPointerDown={(e) => {
          e.preventDefault();
          setOpen((prev) => !prev);
        }}
        className="op-keycap w-11 h-11 rounded-xl flex items-center justify-center text-[#1C1C1E] cursor-pointer"
      >
        <Settings className="w-5 h-5" />
      </button>

      {open && (
        <div
          data-testid="settings-menu-popover"
          className="absolute right-0 top-13 z-50 w-72 rounded-2xl bg-[#EAE8E3] border-2 border-[#1C1C1E] shadow-[0_12px_32px_rgba(28,28,30,0.25)] p-3 flex flex-col gap-3"
        >
          {/* Language Section */}
          <div className="flex flex-col gap-2">
            <span className="px-0.5 font-mono-tech text-[10px] font-extrabold tracking-widest uppercase text-[#7A776E]">
              {t.settings.language}
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {LOCALE_OPTIONS.map((opt) => {
                const isSelected = locale === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    data-testid={`locale-btn-${opt.code}`}
                    data-active={isSelected ? 'true' : 'false'}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setLocale(opt.code);
                    }}
                    className={`h-9 px-2.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-[#1C1C1E] text-[#F5F4F0] shadow-xs'
                        : 'bg-[#F5F4F0] text-[#1C1C1E] border border-[#CBC7BC] hover:bg-[#DCD9D0]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        isSelected ? 'bg-[#FF4D00]' : 'bg-[#B8B4A8]'
                      }`}
                    />
                    <span className="truncate">{opt.nativeLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="h-px bg-[#CBC7BC]" />

          {/* About BEATPIE Section (concise version, date, copyright & feedback link) */}
          <div className="flex flex-col gap-2">
            <span className="px-0.5 font-mono-tech text-[10px] font-extrabold tracking-widest uppercase text-[#7A776E]">
              {t.settings.aboutTitle}
            </span>

            <div className="op-recessed rounded-xl p-2.5 flex flex-col gap-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#6E6B63]">
                  {t.settings.version}
                </span>
                <span
                  data-testid="about-version"
                  className="font-mono-tech font-extrabold text-[#1C1C1E]"
                >
                  {APP_VERSION}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#6E6B63]">
                  {t.settings.updatedAt}
                </span>
                <span className="font-mono-tech font-bold text-[#1C1C1E]">
                  {APP_UPDATED_AT}
                </span>
              </div>
              <p className="pt-1 border-t border-[#CBC7BC] text-[10px] font-bold text-[#6E6B63] leading-snug">
                {COPYRIGHT_TEXT}
              </p>
            </div>

            <a
              href={FEEDBACK_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="bug-report-link"
              className="op-keycap-orange h-10 px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs font-extrabold text-[#F5F4F0] no-underline cursor-pointer"
            >
              <span>{t.settings.reportBug}</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
