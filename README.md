# NotifyChat

Private desktop chat alert monitor for Twitch streamers. NotifyChat connects directly to your Twitch channel, plays built-in or custom audio alerts when messages arrive, and shows popups on your screen (or a dedicated second-monitor Alert HUD window) so you never miss chat while gaming.

## Features

- **Direct Twitch IRC Connection**: Connects directly to `wss://irc-ws.chat.twitch.tv:443` with no Twitch OAuth keys or external server required.
- **Custom Sound Alerts**: 6 built-in Web Audio chimes plus custom `.mp3` / `.wav` / `.ogg` sound uploads, master volume, cooldowns, and keyword or priority filters.
- **Streamer Screen Alerts**: Floating corner popups, unread tracking, browser/window title flashing, OS desktop notifications, and a standalone second-monitor **Alert HUD** window (`Always On Top` supported in desktop mode).
- **Built-in Auto-Update**: The toolbar checks GitHub Releases on launch and offers a one-click update (falls back to the release download page when a signed update manifest is not available yet).
- **3 Program Themes**: Switch cleanly between **Dark Green**, **Dark Purple**, and **Dark Blue**.
- **100% Standalone Tauri Desktop App**: In desktop builds, all state, Twitch chat listening, and Alert HUD windows run locally on your machine with zero dependence on external preview URLs.

## Running Locally (Web Preview)

```bash
npm install
npm run dev
```

## Running & Compiling Desktop Installers (Tauri v2)

Prerequisites for local native builds:
- [Node.js 20+](https://nodejs.org/)
- [Rust & Cargo](https://rustup.rs/)
- [Tauri v2 system prerequisites](https://v2.tauri.app/start/prerequisites/) (WebView2 on Windows, Xcode CLT on macOS, WebKitGTK 4.1 on Linux)

Run the desktop app in development:

```bash
npm run tauri:dev
```

Compile native installers locally (`.exe`/`.msi` on Windows, `.dmg` on macOS, `.AppImage`/`.deb` on Linux):

```bash
npm run build:installer
```

Compiled installers are output to `src-tauri/target/release/bundle/`.

## Automatic GitHub Installer Compiler

Pushing to `main` (or pushing a version tag like `v0.1.0`, or triggering **Actions -> Build NotifyChat Installers -> Run workflow**) automatically compiles Windows, macOS, and Linux installers via `.github/workflows/build-installers.yml` and attaches them to the workflow artifacts and GitHub Releases.

## Enabling Signed Auto-Updates

The in-app updater verifies signed release artifacts. To publish signed updates, add the private key generated with `npx tauri signer generate` as a repository secret:

1. Open **Settings -> Secrets and variables -> Actions** in the GitHub repository.
2. Create a secret named `TAURI_SIGNING_PRIVATE_KEY` containing the full contents of your private key file (for example `%USERPROFILE%\.tauri\notifychat.key`).
3. If the key was generated with a password, also create `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.

When the secret is present, the workflow builds and uploads the updater manifest (`latest.json`) and `.sig` files automatically. Without it, installers are still built, and the update button falls back to opening the GitHub release download page.
