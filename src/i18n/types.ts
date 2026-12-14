import type { InstrumentId } from '../types/music';

export type Locale =
  | 'zh-TW'
  | 'en'
  | 'zh-CN'
  | 'ja'
  | 'ko'
  | 'fr'
  | 'es'
  | 'ru';

export interface LocaleOption {
  code: Locale;
  nativeLabel: string;
}

export const LOCALE_OPTIONS: readonly LocaleOption[] = [
  { code: 'zh-TW', nativeLabel: '繁體中文' },
  { code: 'en', nativeLabel: 'English' },
  { code: 'zh-CN', nativeLabel: '简体中文' },
  { code: 'ja', nativeLabel: '日本語' },
  { code: 'ko', nativeLabel: '한국어' },
  { code: 'fr', nativeLabel: 'Français' },
  { code: 'es', nativeLabel: 'Español' },
  { code: 'ru', nativeLabel: 'Русский' },
] as const;

export interface TranslationMessages {
  common: {
    cancel: string;
    play: string;
    pause: string;
    stop: string;
    scrubProgress: string;
    mute: string;
    unmute: string;
    delete: string;
  };
  splash: {
    tapToStart: string;
    loading: string;
  };
  instruments: Record<InstrumentId, string>;
  pie: {
    addRingTitle: string;
    volumeTitle: string;
    volumeLabel: string;
    removeRingTitle: string;
    pieAriaLabel: string;
  };
  roll: {
    meter: string;
    key: string;
    bars: string;
    beatsUnit: string;
    toggleChord: string;
    removeNote: string;
    resizeHint: string;
  };
  timeline: {
    loopShort: string;
    songShort: string;
    loopFull: string;
    songFull: string;
    segmentsCount: (segs: number, bars: number) => string;
    barsShort: (bars: number) => string;
    expand: string;
    collapse: string;
    addBlockTitle: string;
    addEmptyLoop: string;
    insertExistingHeader: string;
    segmentLabel: (label: string) => string;
    linkedHint: string;
    moveLeft: string;
    moveRight: string;
    duplicate: string;
    duplicateTitle: string;
    fork: string;
    forkTitleLinked: string;
    forkTitleSolo: string;
    removeSegment: string;
  };
  project: {
    menuTitle: string;
    sectionProject: string;
    saveProject: string;
    openProject: string;
    importTag: string;
    newProject: string;
    resetTag: string;
    sectionExport: string;
    exportMp3: string;
    exportMp3Tag: string;
    exportWav: string;
    exportWavTag: string;
    defaultProjectName: string;
    saveModalTitle: string;
    saveModalPrompt: string;
    filenamePreview: string;
    confirmSave: string;
    saving: string;
    confirmLoadTitle: string;
    confirmNewTitle: string;
    confirmLoadBody: (name: string) => string;
    confirmNewBody: string;
    confirmCancel: string;
    confirmLoadBtn: string;
    confirmNewBtn: string;
    toastSaved: (filename: string) => string;
    toastSaveError: string;
    toastLoaded: (name: string) => string;
    toastLoadError: string;
    toastReset: string;
    toastExported: (fmt: string, filename: string) => string;
    toastExportError: (fmt: string) => string;
  };
  settings: {
    title: string;
    language: string;
    aboutTitle: string;
    version: string;
    updatedAt: string;
    reportBug: string;
  };
  mobile: {
    tabPie: string;
    tabRoll: string;
    bpmTapHint: string;
  };
}
