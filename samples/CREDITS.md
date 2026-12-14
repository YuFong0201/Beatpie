# BeatPie Studio 開源音源與取樣授權聲明 (CREDITS)

本目錄下存放之 `.mp3`（128kbps, 44.1kHz）樂器取樣檔供 `Tone.Sampler` 離線載入使用（全數採用 `.mp3` 格式以確保 Web、iPad Safari 與 Tauri 桌面端 100% 相容，不使用 `.ogg`）。

## 10 種樂器音色清單與推薦開源來源

| Instrument ID | 中文名稱 | 檔案清單 | 推薦開源音色庫與授權 |
| :--- | :--- | :--- | :--- |
| `piano` | 平台鋼琴 | `C3.mp3`, `Fs3.mp3`, `C4.mp3`, `Fs4.mp3`, `C5.mp3` | Salamander Grand Piano (Alexander Holm, CC-BY 3.0) / tonejs-instruments (MIT) |
| `marimba` | 馬林巴木琴 | `C3.mp3`, `Fs3.mp3`, `C4.mp3`, `Fs4.mp3`, `C5.mp3` | VSCO 2 Community Edition (Versilian Studios, CC0 1.0 Public Domain) |
| `glockenspiel` | 鋼片琴 | `C4.mp3`, `Fs4.mp3`, `C5.mp3`, `Fs5.mp3` | VSCO 2 Community Edition (CC0 1.0) / tonejs-instruments |
| `guitar` | 木吉他 | `C3.mp3`, `Fs3.mp3`, `C4.mp3`, `Fs4.mp3`, `C5.mp3` | tonejs-instruments Acoustic Guitar (MIT / CC-BY 3.0) |
| `pizzicato` | 弦樂撥奏 | `C3.mp3`, `Fs3.mp3`, `C4.mp3`, `Fs4.mp3`, `C5.mp3` | VSCO 2 Community Edition (CC0 1.0) |
| `flute` | 長笛 | `C4.mp3`, `E4.mp3`, `A4.mp3`, `C5.mp3`, `E5.mp3`, `A5.mp3`, `C6.mp3` | tonejs-instruments Flute (CC-BY / MIT) |
| `trumpet` | 小號 | `C3.mp3`, `Fs3.mp3`, `C4.mp3`, `Fs4.mp3`, `C5.mp3` | VSCO 2 Community Edition (CC0 1.0) / tonejs-instruments |
| `bass` | 電貝斯 | `C2.mp3`, `Fs2.mp3`, `C3.mp3`, `Fs3.mp3` | tonejs-instruments Electric Bass (MIT / CC-BY 3.0) |
| `drums` | 原聲爵士鼓 | `kick.mp3`, `snare.mp3`, `hihat.mp3`, `clap.mp3` | Open-Source One-Shot Percussion Samples (CC0 1.0) |
| `percussion` | 教室打擊樂 | `bongo.mp3`, `woodblock.mp3`, `shaker.mp3`, `triangle.mp3` | VSCO 2 Community Edition (CC0 1.0) |

## 替換自訂音檔說明
若未來欲替換為其他高音質錄音取樣，只需以 `ffmpeg` 裁切頭尾靜音並標準化音量後轉為 128kbps 44.1kHz `.mp3`，依上述檔名覆蓋對應目錄即可（無需修改程式碼）。
