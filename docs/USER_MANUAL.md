# Xfiler user manual

Xfiler is a file manager for Windows and Android, made by **AntonInnovaticA Labs**, Tirunelveli, Tamil Nadu, India. It browses, copies, compresses, encrypts and hides your files, and it shows how your storage is used.

## Getting started

- **Windows:** run `Xfiler-Setup-1.0.0.exe`, pick an install folder, and open Xfiler from the Start menu or the desktop shortcut.
- **Android:** install `Xfiler.apk`. On first launch, tap **Allow access** and turn on **All files access** for Xfiler. Without it, Android only lets Xfiler see its own folder.

On Android, the phone's **back** button closes menus, dialogs and the viewer first, then goes back through folders, and finally to Home.

The screen has three parts:

1. **Side menu** (always visible on wide screens; tap ☰ on phones): Places, Library, Protect, Tools, quick switches.
2. **Tabs** along the top. Every tab remembers its own folder and history. Use **+** or `Ctrl+T` for a new tab.
3. **Content**: Home, a folder, a library, or a tool.

## Home

The storage band at the top shows free space. After you run **Analyze**, the band is split by type (images, videos, music, documents, apps, archives, other). The tiles below open libraries, the vault, the recycle bin and the tools. Numbers on tiles are item counts.

## Browsing folders

- **Open** a folder or file: double-click (Windows) or tap (Android).
- **Select**: click once (Windows), `Ctrl`-click to add, `Shift`-click for a range. On a phone, long-press an item, then tap others.
- **Right-click** (or the **More** button in the selection bar) for every action on the selection.
- **Breadcrumbs** at the top jump to any parent folder. The arrow buttons go back and up.
- **Toolbar**: new folder/file, sort (name, date, size, type), grid/list view, refresh.
- **Copy / Cut → Paste**: choose Copy or Cut, open the destination, press **Paste here** in the brass bar. Name clashes become `name (1).ext` — nothing is overwritten.
- **Favorites**: right-click a folder → Add to favorites. Favorites appear under Places.

### Keyboard shortcuts (Windows)

| Keys | Action |
|---|---|
| Ctrl+C / Ctrl+X / Ctrl+V | Copy, cut, paste |
| Delete / Shift+Delete | Recycle bin / more options |
| F2 | Rename |
| Ctrl+A | Select all |
| Ctrl+F | Search |
| Ctrl+T / Ctrl+W | New tab / close tab |
| Backspace or Alt+← | Back |
| Alt+↑ | Up one folder |
| F5 | Refresh |

## Libraries

Images, Videos, Music, Documents, Apps & installers, Archives and Encrypted files collect matching files from your main folders (Desktop, Downloads, Documents, Pictures, Videos, Music on Windows; the whole internal storage on Android).

## Crystal image viewer

Open any picture to start the viewer. The photo floats on a blurred, glass-like copy of itself.

- **Zoom**: mouse wheel or pinch; double-click/double-tap toggles between fit and close-up. `+` / `-` / `0` (fit) / `1` (actual pixels).
- **Move**: drag when zoomed in. **Next/previous**: arrows, swipe, or the filmstrip.
- **Rotate** `R`, **Flip** `F`, **Slideshow** `Space`.
- **Background** (diamond button): Crystal, Dark, or a transparency grid for PNG/WebP with see-through areas.
- **Adjust** `A`: brightness, contrast, saturation and hue for viewing. Your file is never changed.
- **Details** `I`: dimensions, megapixels, size, date and location.
- **More** (⋮): open with another app, hide in vault, delete.

Videos and music open in the same viewer. Music plays through the folder as a playlist.

## Encrypting files

Select files → **Encrypt** (or right-click → Encrypt with a password). Each file becomes `name.ext.xflr`.

- **Cipher:** AES-256-GCM. Data is processed in 1 MiB chunks; each chunk is authenticated and tied to its position, so any change, truncation or reordering is detected.
- **Key:** each file gets its own random 256-bit key. That key is sealed with a key derived from your password using **Argon2id** (64 MiB memory on Windows, 32 MiB on Android), which makes password guessing slow and expensive.
- The original name and dates are encrypted inside the file too.
- Tick **Securely remove the originals** to overwrite and delete the unencrypted files.

To open: tap the `.xflr` file, or select it and choose **Decrypt**. A wrong password or a damaged file is reported; nothing half-decrypted is left behind.

**There is no password recovery.** Keep your passwords safe.

`.xflr` files work on both Windows and Android — encrypt on one, decrypt on the other.

### Folders

Encryption works on files. For a folder, use **Zip + encrypt**: Xfiler zips it, encrypts the zip as `name.zip.xflr`, and securely removes the temporary zip.

## Vault (hidden files)

The vault makes files vanish from normal view.

1. Open **Vault** and create a vault password (first time only).
2. Select files or folders anywhere → **Hide**.
3. Each file is encrypted with the vault key and moved into Xfiler's private store under a random name. The original is overwritten and deleted.

Hidden files do not appear in any folder, library, search, gallery app or other file manager. On Android the store sits in Xfiler's app-private storage, which other apps cannot read. On Windows it is a hidden system folder inside Xfiler's AppData, and Xfiler itself never lists or shares it.

In the vault you can preview images, videos and audio (decrypted in memory only), **Restore** files to their original or another folder, **Delete forever**, **Change password** (re-seals the vault key; files are not re-encrypted), and **Lock now**. The vault also locks itself after the time you choose in Settings.

Notes:

- When you uninstall Xfiler on Android 10 or later, Android asks whether to **keep app data** — tick it to keep the vault. If you don't, the vault is deleted. Restore your files first to be safe.
- On Android, screenshots and the recent-apps preview are blocked while the vault is open.
- The vault is excluded from Google cloud backup and phone-to-phone transfer, so it never leaves the device.
- "Vanish" means hidden and encrypted, not invisible to a computer administrator. Someone with full access can see that Xfiler stores encrypted data, but cannot read it without your password.
- Overwriting before delete is best effort on SSDs and phone flash memory.

## Archives

- **Compress to zip**: select → Compress to zip. Pictures, videos and existing archives are stored without re-compressing, which is faster.
- **Browse archive**: open a `.zip` to see its contents with sizes and space saved.
- **Extract**: all here, only ticked items, or (Windows) to a folder you choose. Unsafe paths inside archives (like `../`) are refused.
- `.gz` files can be extracted too.

## Recycle bin

With the recycle bin on, deleted items move to Xfiler's bin and can be restored to where they came from. Turn it off in the side menu for permanent deletes. **Delete permanently** in the right-click menu skips the bin.

## Space analyzer, duplicates and cleaner

- **Space analyzer** totals your storage by file type, lists the biggest folders and the 100 largest files. Right-click a folder → Analyze this folder for a closer look.
- **Duplicate finder** groups files with identical contents (SHA-256). Extra copies are ticked for you; the first one is kept.
- **Cleaner** finds old temporary files, logs and partial downloads, thumbnail caches, empty folders, and big downloads untouched for 90 days. Review, untick what you want to keep, then **Clean selected**.

## Network

- **Windows — View on PC / LAN share:** pick a folder and **Start sharing**. Xfiler shows an address such as `http://192.168.1.20:8686` and a 6-digit PIN. On any phone or computer on the same Wi-Fi, open the address, enter the PIN, then browse, download or stream. Tick *Allow uploads* to let others drop files in. The PIN changes every time. Press **Stop sharing** when done.
- **Android — Connect to PC:** enter the address shown by Xfiler on your PC to open it.

## New files logger

While Xfiler is open, the logger lists newly created files (downloads, screenshots, exports) with their folder. Tap one to open its folder.

## Note editor

Opens text, code, CSV, JSON, Markdown and log files up to 5 MB. `Ctrl+S` saves; the wrap button switches word wrap.

## Settings

- **Display:** theme (Ocean, Midnight, Crystal), crystal viewer, hidden files, system files, thumbnails, folder icons.
- **Files:** recycle bin, confirm before delete, overwrite originals, zip compression level, home and download folders.
- **Security:** app lock PIN (stored as an Argon2id hash), vault auto-lock time, vault password.
- **Notifications & history:** new-file notices, forget tabs on exit.

## Troubleshooting

| Problem | What to do |
|---|---|
| Android shows few or no files | Settings → Apps → Xfiler → All files access → Allow |
| "Wrong password or file has been tampered with" | Check the password (it is case-sensitive). If it is right, the file was damaged or altered. |
| Vault says locked | It auto-locks after the set time. Unlock it again. |
| LAN share cannot be reached | Both devices must be on the same Wi-Fi; allow Xfiler through Windows Firewall when asked (Private networks). |
| Windows SmartScreen warning on install | The installer is not code-signed yet. Choose More info → Run anyway. |

## About

Xfiler 1.0 · © AntonInnovaticA Labs, Tirunelveli, Tamil Nadu, India.
Built with Electron, Capacitor, fflate, hash-wasm and the Anek Latin typeface by Ek Type.
