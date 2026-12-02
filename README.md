# Xfiler

File manager for **Windows and Android** with password encryption, a hidden vault, archives, a space analyzer, a cleaner, LAN sharing and a crystal image viewer.

© 2026 **AntonInnovaticA Labs**, Tirunelveli, Tamil Nadu, India.

## Layout

| Path | What it is |
|---|---|
| `src/core/xcrypt.js` | XFLR encrypted format: Argon2id → KEK wraps a per-file AES-256-GCM key; 1 MiB authenticated chunks with index + final flag (detects tamper, truncation, reordering). Vault key management. Shared by both platforms. |
| `src/core/archive.js` | Streaming zip/gzip (fflate) with zip-slip protection |
| `src/ui/` | Shared UI (vanilla JS, bundled by esbuild): app shell, pages, crystal viewer |
| `src/ui/platform/webcore.js` | Full API for Android/web on a small storage driver |
| `src/ui/platform/drivers.js` | Capacitor (Android) driver + in-memory demo driver |
| `electron/` | Desktop main process, preload bridge, Node backend (fs, vault, trash, analyzer, cleaner, LAN share) |
| `android/` | Capacitor project + `XfilerNativePlugin.java` (all-files access, ranged I/O, statfs, open-with) |
| `build/` | Icon sources (SVG/PNG/ICO), NSIS installer script, licence |
| `docs/USER_MANUAL.md` | User manual (also shown in-app) |
| `test/` | Crypto, desktop backend and Android-engine tests |

## Build

```bash
npm ci
npm test                 # crypto + backend + android-engine tests
npm start                # run desktop app in dev
npm run dist:win         # dist/Xfiler-Setup-<ver>.exe (Linux or Windows; no Wine needed)
npm run android:sync     # copy UI into android/
cd android && ./gradlew assembleDebug   # needs Android SDK + JDK 21
```

`.github/workflows/build.yml` builds the APK (debug; signed release if `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` secrets exist) and the Windows installer on every push to `main`.

## Security notes

- No password recovery by design.
- Vault blobs live in app-private storage (Android) / hidden system folder in `%APPDATA%\Xfiler\store` (Windows); filenames are random, names and paths are inside the encrypted index.
- Secure overwrite before delete is best effort on SSD/flash.
- LAN share: per-session 6-digit PIN, HttpOnly cookie, path confinement to the chosen folder, vault/recycle never served. Plain HTTP on the local network — don't use on untrusted Wi-Fi.
