# ClipsOverlay

A frameless, always-on-top clip-review overlay for desktop. Hit the global hotkey from any app, scrub through your gameplay clips with frame-accurate precision, balance every audio track independently, trim, and export — all without leaving the game window behind.

Built with Electron, React, Vite, Tailwind, and Zustand. Bundles `ffmpeg-static` so it runs without external dependencies.

## Features

- **Glass overlay UI** — three floating panels (Library / Player / Mixer) over a procedural aurora wallpaper. Frameless, transparent, always-on-top.
- **Global hotkey** — toggle the overlay from anywhere (default `Cmd/Ctrl+Shift+V`, configurable).
- **Frame-accurate scrubbing** — uses an in-process `clip://` privileged protocol with full HTTP-Range support so seeks land on the exact frame.
- **Multi-track audio mixing** — extracts every audio stream (Desktop / Mic / Discord / Game etc.) to per-track WAVs, plays them through a Web Audio graph synced with the muted video element, and lets you adjust gain / mute / solo per track in real time.
- **Frame stepping** — `,` / `.` step one frame back/forward at the clip's native FPS.
- **Trim with `I` / `O`** — set in/out points, optionally loop the range, then export.
- **Speed presets** — `0.1x` to `2x` plus `J` / `K` / `L` shuttle controls.
- **ffmpeg export** — full re-encode (H.264 / H.265 / stream-copy) with the current audio mix, or audio-only export of a single track to MP3 / AAC / WAV / FLAC.
- **Sidecar tag files** — drop a `clip.txt` next to `clip.mp4` (one tag per line) and the library indexes them automatically. The tag button creates and opens the sidecar in your default editor.
- **Auto-update** — wired to GitHub Releases via `electron-updater`.
- **Tray + custom chrome** — sits in the system tray; custom traffic-light controls.

## Hotkeys

| Key                  | Action                                    |
| -------------------- | ----------------------------------------- |
| `Cmd/Ctrl+Shift+V`   | Show / hide overlay (configurable)        |
| `Esc`                | Hide overlay                              |
| `Space`              | Play / pause                              |
| `,` / `.`            | Step one frame back / forward             |
| `J` / `K` / `L`      | Halve speed / pause / double speed        |
| `1` … `6`            | Speed presets (0.1, 0.25, 0.5, 1, 1.5, 2) |
| `I` / `O`            | Set in / out point at playhead            |
| `F`                  | Fullscreen the player                     |
| `Cmd/Ctrl+K` or `+F` | Focus the library search                  |

## Quick start (development)

```bash
git clone https://github.com/spoofer8/clips-overlay.git
cd clips-overlay
npm install
npm run dev
```

`npm run dev` runs the main TypeScript watcher, the Vite dev server (renderer), and Electron concurrently — the overlay opens on the configured hotkey.

## Configuration

Settings live in `config.ini` next to the executable (or in the project root in dev). All fields are also editable from the in-app **Settings** panel.

```ini
[Settings]
hotkey = CommandOrControl+Shift+V
videosFolder = /Users/you/Movies/clips
glassIntensity = 1.0
density = comfy
autoUpdate = true
alwaysOnTop = true
```

| Field            | Notes                                          |
| ---------------- | ---------------------------------------------- |
| `hotkey`         | Electron Accelerator string                    |
| `videosFolder`   | Absolute path to the folder ClipsOverlay scans |
| `glassIntensity` | `0.3` – `1.6`. Scales blur, saturation, tint   |
| `density`        | `comfy` or `compact`                           |
| `autoUpdate`     | Check GitHub Releases on startup               |
| `alwaysOnTop`    | Keep overlay above other windows               |

## Building installers

```bash
# All platforms (uses local toolchain)
npm run package

# Windows only
npm run package:win

# macOS only (unsigned)
npm run package:mac
```

Artifacts land in `release/`. The CI workflow at `.github/workflows/build.yml` builds both targets on every push to `main` and uploads the artifacts; `release.yml` publishes to GitHub Releases on `v*` tags so `electron-updater` clients pick them up.

## Project layout

```
src/
  main/        Electron main process (Node) — config, ffmpeg, IPC, updater
  renderer/    React UI (Vite) — components, hooks, audio graph, store
  shared/      Types and IPC channel constants used by both processes
build/         Tray + app icons (consumed by electron-builder)
scripts/      One-shot generators (e.g. tray icon)
```

`tsconfig.main.json` builds the main bundle (CommonJS, `dist/main/`); `tsconfig.renderer.json` is consumed by Vite for the renderer (ESM, `dist/renderer/`).

## License

MIT.
