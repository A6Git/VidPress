# Xfiler user manual

Xfiler is a file manager for Windows and Android, made by **AntonInnovaticA Labs**, Tirunelveli, Tamil Nadu, India. It browses, copies, compresses, encrypts and hides your files, and it shows how your storage is used.

## Getting started

- **Windows:** run `Xfiler-Setup-2.0.2.exe`, pick an install folder, and open Xfiler from the Start menu or the desktop shortcut.
- **Android:** install `Xfiler.apk`. On first launch, tap **Allow access** and turn on **All files access** for Xfiler. Without it, Android only lets Xfiler see its own folder.

### Using Xfiler on Android

- **First start:** Xfiler shows *Allow Xfiler to manage your files*. Tap **Open the permission screen**, switch on **All files access**, and come back — your folders appear straight away.
- **Bottom bar:** Home · Files · Sorted (smart collections) · Vault · More (the full menu).
- **Tap** opens a file or folder. **Long-press** starts selecting (you feel a short buzz); then tap more items to add them. The ✕ at the left of the selection bar clears it.
- **+ button** (bottom right, inside folders): new folder, new text file, create key file.
- **Swipe left or right** on the screen to move between open tabs; the dots above the bottom bar show which tab you are on. Swipes that start at the very edge of the screen are left to Android's own back gesture.
- The phone's **back** button closes menus, dialogs and the viewer first, then goes back through folders, then to Home.
- If anything goes wrong, a message appears at the bottom of the screen; **Settings → Diagnostics → Copy** collects the details to send to us.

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

## Smart collections

**Library → Smart collections** sorts every file by what it is and where it came from:

| Collection | What goes in |
|---|---|
| Camera | Photos and videos in DCIM |
| Screenshots | Screen captures and recordings |
| WhatsApp / Telegram | Media received in those apps |
| Downloads | Everything in Download(s) folders |
| Voice & recordings | Call recordings, voice notes, sounds |
| PDFs, Office documents, E-books | By document type |
| Code & config | Scripts, JSON, YAML, Terraform and similar |
| App installers, Archives, Encrypted | APK/EXE, ZIP/7z/RAR, .xflr |
| Large files | 100 MB and bigger |
| Changed this week | Edited in the last 7 days |
| Untouched for a year | Over 1 MB and not changed in 365 days — good clean-up candidates |
| Unknown type | Files with no recognised extension |

A file can be in more than one collection. Tap a card to open its files; **Scan again** refreshes the counts.

**Real type check:** Properties shows the *real* type read from the file's first bytes, and warns when it does not match the extension (for example a photo renamed to `.dat`). Opening a file with no or a wrong extension uses its real type.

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

Select files or folders → **Encrypt**. Each file becomes `name.ext.xflr`; folders are encrypted file by file and keep their structure.

**Protection level** (how hard the password is to guess):

| Level | Argon2id memory × passes | Unlock time | Use for |
|---|---|---|---|
| Standard | 64 MB × 3 | under a second | everyday files |
| Strong | 128 MB × 4 | 1–2 s | personal documents, IDs, finances |
| Paranoid | 256 MB × 6 (128 MB on phones) | several seconds | your most sensitive files |

Higher levels make every password guess cost an attacker much more memory and time. They do not make a weak password strong — the meter under the password shows how strong it is.

**Key file (second factor):** add a key file and the file opens only with *both* the password and that key file. Create one with **New → Create key file** (64 random bytes), or use any file you already keep, such as a photo or song (on Windows choose it in the dialog; on Android long-press a file → More → **Use as key file**). Keep a backup of the key file: if it is lost or changed by even one byte, the encrypted files cannot be opened.

- **Cipher:** AES-256-GCM. Data is processed in 1 MiB chunks; each chunk is authenticated and tied to its position, so any change, truncation or reordering is detected.
- **Key:** each file gets its own random 256-bit key. That key is sealed with a key derived from your password using **Argon2id** (64 MiB memory on Windows, 32 MiB on Android), which makes password guessing slow and expensive.
- The original name and dates are encrypted inside the file too.
- Tick **Securely remove the originals** to overwrite and delete the unencrypted files.

To open: tap the `.xflr` file, or select it and choose **Decrypt**. A wrong password or a damaged file is reported; nothing half-decrypted is left behind.

**There is no password recovery.** Keep your passwords safe.

`.xflr` files work on both Windows and Android — encrypt on one, decrypt on the other.

### Folders

Encryption works on files. For a folder, use **Zip + encrypt**: Xfiler zips it, encrypts the zip as `name.zip.xflr`, and securely removes the temporary zip.

## Hiding files

Select files → **Hide** and choose a mode:

| Mode | Speed | Encrypted | Best for |
|---|---|---|---|
| **Vault** | depends on size | yes (AES-256-GCM) | private photos, documents — anything that must stay unreadable |
| **Quick hide** | instant, even for huge videos | no | getting large files out of sight right now |

Quick-hidden files are moved into a hidden holding folder on the same storage (`.xfq`, with a `.nomedia` marker on Android), so galleries and other apps stop showing them. Find them in **Vault → Quick hidden**, where you can **Unhide** them or **Move into encrypted vault**. When a vault exists, the Quick hidden list is shown only after unlocking it.

### Decoy vault (second password)

In the unlocked vault, **Add another vault** creates a completely separate vault opened by a different password. If you are ever pressured to unlock Xfiler, give that password: it opens the decoy, and the real vault stays hidden. On disk all vaults look the same, so nobody can tell how many exist or which one is real. Each vault has its own files and its own password; Change password changes only the vault that is open.

## Vault (encrypted hidden files)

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

- **Display:** theme (Crystal — the default glass look, Crystal Night, Ocean, Midnight), crystal viewer, hidden files, system files, thumbnails, folder icons.
- **Files:** recycle bin, confirm before delete, overwrite originals, zip compression level, home and download folders.
- **Security:** app lock PIN (stored as an Argon2id hash), vault auto-lock time, vault password.
- **Notifications & history:** new-file notices, forget tabs on exit.

## Motion and themes

Screens slide and fade into each other, buttons ripple where you press, and dialogs spring open. If your device is set to **reduce motion** (Android: Settings → Accessibility → Remove animations; Windows: Settings → Accessibility → Visual effects → Animation effects off), Xfiler turns all of this off automatically.

## Speed on Android

Folder scans for Analyze, Smart collections, Cleaner, Duplicates, Search and the library counts run in native Android code on a background thread, with one call per scan. App-private folders (`Android/data`, `Android/obb`) are skipped. Grid thumbnails are small cached previews instead of full photos. Library counts are cached for two minutes and refreshed after you change files.

Big folders open instantly: Xfiler draws the first screenful at once and adds the rest in small batches while you scroll, and items off-screen are not drawn at all. On phones the glass effect is kept to the top and bottom bars (cards use a solid frosted colour), and screen transitions only slide and fade, so scrolling stays smooth on mid-range phones.

## Troubleshooting

| Problem | What to do |
|---|---|
| Android shows few or no files | Settings → Apps → Xfiler → All files access → Allow |
| "Wrong password or file has been tampered with" | Check the password (it is case-sensitive). If it is right, the file was damaged or altered. |
| Vault says locked | It auto-locks after the set time. Unlock it again. |
| "This file also needs its key file" | It was encrypted with password + key file. Choose the same key file before decrypting. |
| Hidden files missing after reinstall (Android) | Quick-hidden files are still in `.xfq` on your storage; the encrypted vault is gone unless you kept app data when uninstalling. |
| LAN share cannot be reached | Both devices must be on the same Wi-Fi; allow Xfiler through Windows Firewall when asked (Private networks). |
| Windows SmartScreen warning on install | The installer is not code-signed yet. Choose More info → Run anyway. |

## About

Xfiler 2.0.2 · © AntonInnovaticA Labs, Tirunelveli, Tamil Nadu, India.
Built with Electron, Capacitor, fflate, hash-wasm and the Anek Latin typeface by Ek Type.
