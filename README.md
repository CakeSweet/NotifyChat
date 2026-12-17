# NotifyChat

Private desktop chat alert monitor for Twitch streamers. NotifyChat connects directly to your Twitch channel, plays built-in or custom audio alerts when messages arrive, and shows popups on your screen (or a dedicated second-monitor Alert HUD window) so you never miss chat while gaming.

## Features

- **Direct Twitch IRC Connection**: Connects directly to `wss://irc-ws.chat.twitch.tv:443` with no Twitch OAuth keys or external server required.
- **Custom Sound Alerts**: 6 built-in Web Audio chimes plus custom `.mp3` / `.wav` / `.ogg` sound uploads, master volume, cooldowns, and keyword or priority filters.
- **Streamer Screen Alerts**: Floating corner popups, unread tracking, browser/window title flashing, OS desktop notifications, and a standalone second-monitor **Alert HUD** window (`Always On Top` supported in desktop mode).
- **100% Standalone Tauri Desktop App**: In desktop builds, all state, Twitch chat listening, and Alert HUD windows run locally on your machine with zero dependence on external preview URLs.
