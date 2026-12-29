use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use serde_json::{json, Value};

const DEFAULT_OBS_PORT: u16 = 17389;

struct ObsSnapshot {
    config: Value,
    language: String,
    app_theme: String,
    active_alerts: Vec<Value>,
}

impl ObsSnapshot {
    fn default_config() -> Value {
        json!({
            "position": "bottom-left",
            "theme": "studio-dark",
            "durationSeconds": 6,
            "maxVisible": 3,
            "showTimestamp": true,
            "showRoleLabel": true,
            "showOnConsoleScreen": true
        })
    }

    fn to_json(&self) -> Value {
        json!({
            "config": self.config,
            "language": self.language,
            "appTheme": self.app_theme,
            "activeAlerts": self.active_alerts
        })
    }

    fn prune_expired(&mut self, now_ms: i64) {
        self.active_alerts.retain(|item| {
            let expires_at = item
                .get("expiresAt")
                .and_then(|v| v.as_i64().or_else(|| v.as_f64().map(|f| f as i64)))
                .unwrap_or(0);
            expires_at <= 0 || expires_at > now_ms
        });
    }
}

pub struct ObsOverlayState {
    port: u16,
    snapshot: Arc<Mutex<ObsSnapshot>>,
    clients: Arc<Mutex<Vec<TcpStream>>>,
}

fn current_time_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn write_http_response(
    stream: &mut TcpStream,
    status: &str,
    content_type: &str,
    body: &[u8],
) {
    let header = format!(
        "HTTP/1.1 {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nCache-Control: no-cache, no-store, must-revalidate\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
        status,
        content_type,
        body.len()
    );
    let _ = stream.write_all(header.as_bytes());
    let _ = stream.write_all(body);
    let _ = stream.flush();
}

fn handle_client(
    mut stream: TcpStream,
    snapshot: Arc<Mutex<ObsSnapshot>>,
    clients: Arc<Mutex<Vec<TcpStream>>>,
) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(2)));
    let _ = stream.set_nodelay(true);

    let mut buf = [0u8; 4096];
    let bytes_read = match stream.read(&mut buf) {
        Ok(n) if n > 0 => n,
        _ => return,
    };

    let request = String::from_utf8_lossy(&buf[..bytes_read]);
    let first_line = request.lines().next().unwrap_or("");
    let raw_path = first_line.split_whitespace().nth(1).unwrap_or("/");
    let path = raw_path.split('?').next().unwrap_or("/");

    match path {
        "/events" => {
            let state_json = {
                if let Ok(mut snap) = snapshot.lock() {
                    snap.prune_expired(current_time_ms());
                    snap.to_json().to_string()
                } else {
                    "{}".to_string()
                }
            };
            let init = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream; charset=utf-8\r\nCache-Control: no-cache, no-transform\r\nConnection: keep-alive\r\nAccess-Control-Allow-Origin: *\r\nX-Accel-Buffering: no\r\n\r\nevent: state\ndata: {}\n\n",
                state_json
            );
            if stream.write_all(init.as_bytes()).is_err() || stream.flush().is_err() {
                return;
            }
            if let Ok(mut list) = clients.lock() {
                if list.len() >= 16 {
                    list.remove(0);
                }
                list.push(stream);
            }
        }
        "/state" => {
            let body = {
                if let Ok(mut snap) = snapshot.lock() {
                    snap.prune_expired(current_time_ms());
                    snap.to_json().to_string()
                } else {
                    "{}".to_string()
                }
            };
            write_http_response(
                &mut stream,
                "200 OK",
                "application/json; charset=utf-8",
                body.as_bytes(),
            );
        }
        "/" | "/obs-alerts" | "/index.html" => {
            write_http_response(
                &mut stream,
                "200 OK",
                "text/html; charset=utf-8",
                OBS_ALERTS_HTML.as_bytes(),
            );
        }
        "/favicon.ico" => {
            let _ = stream.write_all(b"HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n");
            let _ = stream.flush();
        }
        _ => {
            write_http_response(
                &mut stream,
                "404 Not Found",
                "text/plain; charset=utf-8",
                b"Not Found",
            );
        }
    }
}

impl ObsOverlayState {
    pub fn start() -> Result<Self, String> {
        let listener = TcpListener::bind(("127.0.0.1", DEFAULT_OBS_PORT))
            .or_else(|_| TcpListener::bind(("127.0.0.1", 0)))
            .map_err(|e| format!("Failed to bind OBS overlay server: {e}"))?;
        let port = listener
            .local_addr()
            .map_err(|e| e.to_string())?
            .port();

        let snapshot = Arc::new(Mutex::new(ObsSnapshot {
            config: ObsSnapshot::default_config(),
            language: "en".to_string(),
            app_theme: "dark-blue".to_string(),
            active_alerts: Vec::new(),
        }));
        let clients: Arc<Mutex<Vec<TcpStream>>> = Arc::new(Mutex::new(Vec::new()));

        let accept_snapshot = snapshot.clone();
        let accept_clients = clients.clone();
        std::thread::spawn(move || {
            for incoming in listener.incoming() {
                if let Ok(stream) = incoming {
                    let s = accept_snapshot.clone();
                    let c = accept_clients.clone();
                    std::thread::spawn(move || handle_client(stream, s, c));
                }
            }
        });

        let hb_clients = clients.clone();
        std::thread::spawn(move || loop {
            std::thread::sleep(Duration::from_secs(15));
            if let Ok(mut list) = hb_clients.lock() {
                list.retain_mut(|stream| {
                    stream.write_all(b": keepalive\n\n").is_ok() && stream.flush().is_ok()
                });
            }
        });

        Ok(Self {
            port,
            snapshot,
            clients,
        })
    }

    pub fn url(&self) -> String {
        format!("http://127.0.0.1:{}/obs-alerts", self.port)
    }

    fn broadcast_event(&self, event_name: &str, data: &Value) {
        let frame = format!("event: {}\ndata: {}\n\n", event_name, data);
        if let Ok(mut list) = self.clients.lock() {
            list.retain_mut(|stream| {
                stream.write_all(frame.as_bytes()).is_ok() && stream.flush().is_ok()
            });
        }
    }

    pub fn publish_alert(&self, alert: Value) {
        if let Ok(mut snap) = self.snapshot.lock() {
            snap.prune_expired(current_time_ms());
            let max_visible = snap
                .config
                .get("maxVisible")
                .and_then(|v| v.as_u64())
                .map(|n| n.clamp(1, 8) as usize)
                .unwrap_or(3);
            if let Some(id) = alert.get("id").and_then(|v| v.as_str()) {
                snap.active_alerts
                    .retain(|item| item.get("id").and_then(|v| v.as_str()) != Some(id));
            }
            snap.active_alerts.push(alert.clone());
            if snap.active_alerts.len() > max_visible {
                let overflow = snap.active_alerts.len() - max_visible;
                snap.active_alerts.drain(0..overflow);
            }
        }
        self.broadcast_event("alert", &alert);
    }

    pub fn update_config(&self, config: Value, language: String, app_theme: String) {
        let payload = json!({
            "config": config,
            "language": language,
            "appTheme": app_theme
        });
        if let Ok(mut snap) = self.snapshot.lock() {
            snap.config = config;
            snap.language = language;
            snap.app_theme = app_theme;
        }
        self.broadcast_event("config", &payload);
    }

    pub fn clear_alerts(&self) {
        if let Ok(mut snap) = self.snapshot.lock() {
            snap.active_alerts.clear();
        }
        self.broadcast_event("clear", &json!({}));
    }
}

const OBS_ALERTS_HTML: &str = r##"<!doctype html>
<html lang="en" data-app-theme="dark-blue">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>NotifyChat OBS Alerts Overlay</title>
  <style>
    :root, [data-app-theme="dark-blue"] {
      --app-surface: #0d1422;
      --app-inset: #060911;
      --app-border-strong: rgba(148, 163, 184, 0.24);
      --app-accent: #38bdf8;
      --app-accent-soft: rgba(56, 189, 248, 0.14);
      --app-accent-border: rgba(56, 189, 248, 0.55);
      --app-accent-text: #7dd3fc;
      --app-glass-bg: rgba(10, 22, 44, 0.72);
      --app-glass-border: rgba(56, 189, 248, 0.32);
    }
    [data-app-theme="dark-purple"] {
      --app-surface: #130e24;
      --app-inset: #07050f;
      --app-border-strong: rgba(148, 163, 184, 0.24);
      --app-accent: #a78bfa;
      --app-accent-soft: rgba(167, 139, 250, 0.15);
      --app-accent-border: rgba(167, 139, 250, 0.58);
      --app-accent-text: #c4b5fd;
      --app-glass-bg: rgba(27, 16, 52, 0.72);
      --app-glass-border: rgba(167, 139, 250, 0.34);
    }
    [data-app-theme="dark-green"] {
      --app-surface: #0c1b15;
      --app-inset: #050b08;
      --app-border-strong: rgba(148, 163, 184, 0.24);
      --app-accent: #34d399;
      --app-accent-soft: rgba(52, 211, 153, 0.14);
      --app-accent-border: rgba(52, 211, 153, 0.55);
      --app-accent-text: #6ee7b7;
      --app-glass-bg: rgba(10, 34, 24, 0.72);
      --app-glass-border: rgba(52, 211, 153, 0.32);
    }
    [data-app-theme="dark-red"] {
      --app-surface: #1d0c10;
      --app-inset: #0c0406;
      --app-border-strong: rgba(148, 163, 184, 0.24);
      --app-accent: #f87171;
      --app-accent-soft: rgba(248, 113, 113, 0.15);
      --app-accent-border: rgba(248, 113, 113, 0.56);
      --app-accent-text: #fca5a5;
      --app-glass-bg: rgba(42, 12, 18, 0.72);
      --app-glass-border: rgba(248, 113, 113, 0.34);
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: transparent !important;
      font-family: "DM Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
      color: #f8fafc;
      -webkit-font-smoothing: antialiased;
    }
    .layer {
      position: fixed;
      inset: 0;
      pointer-events: none;
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 24px;
    }
    .layer.pos-top-left { align-items: flex-start; justify-content: flex-start; }
    .layer.pos-top-right { align-items: flex-end; justify-content: flex-start; }
    .layer.pos-bottom-right { align-items: flex-end; justify-content: flex-end; }
    .layer.pos-bottom-left { align-items: flex-start; justify-content: flex-end; }
    .layer.pos-custom { display: block; padding: 0; }
    .custom-anchor {
      position: absolute;
      display: flex;
      gap: 10px;
      max-width: 100vw;
    }
    @keyframes overlayEnter {
      0% { opacity: 0; transform: translate3d(0, 14px, 0) scale(0.97); }
      100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
    }
    .card {
      width: 100%;
      max-width: 420px;
      border-radius: 12px;
      padding: 14px 16px;
      box-shadow: 0 20px 35px -10px rgba(0, 0, 0, 0.65);
      animation: overlayEnter 220ms cubic-bezier(0.16, 1, 0.3, 1) backwards;
    }
    .card.custom-width { max-width: none; }
    .theme-studio-dark {
      background: var(--app-surface);
      border: 1px solid var(--app-border-strong);
      color: #f8fafc;
    }
    .theme-studio-dark.priority { border-color: var(--app-accent-border); }
    .theme-frosted-glass {
      background: var(--app-glass-bg);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid var(--app-glass-border);
      color: #f8fafc;
    }
    .theme-frosted-glass.priority { border-color: var(--app-accent-border); }
    .theme-high-contrast {
      background: #0a0a0a;
      border: 1px solid #525252;
      color: #ffffff;
    }
    .theme-high-contrast.priority { border-color: var(--app-accent); }
    .card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .author-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .icon-box {
      width: 24px;
      height: 24px;
      flex-shrink: 0;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--app-inset);
      color: #cbd5e1;
    }
    .icon-box.priority-sys {
      background: var(--app-accent-soft);
      color: var(--app-accent-text);
    }
    .author {
      font-weight: 600;
      font-size: 16px;
      letter-spacing: -0.01em;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .meta {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: #94a3b8;
      flex-shrink: 0;
    }
    .meta .priority-label { color: var(--app-accent-text); font-weight: 500; }
    .meta .time { font-family: "JetBrains Mono", ui-monospace, monospace; font-variant-numeric: tabular-nums; }
    .body {
      margin: 6px 0 0;
      font-size: 14px;
      line-height: 1.375;
      color: #f1f5f9;
      word-break: break-word;
    }
    .bits {
      display: inline-flex;
      align-items: center;
      margin-right: 6px;
      padding: 1px 6px;
      border-radius: 9999px;
      background: rgba(168, 85, 247, 0.22);
      border: 1px solid rgba(192, 132, 252, 0.4);
      color: #e9d5ff;
      font-size: 11px;
      font-weight: 600;
      vertical-align: middle;
    }
    .emote {
      height: 22px;
      width: auto;
      vertical-align: middle;
      display: inline-block;
      margin: 0 2px;
    }
  </style>
</head>
<body>
  <div id="layer" class="layer pos-bottom-left"></div>
  <script>
    (function () {
      const layer = document.getElementById('layer');
      let alerts = [];
      let config = {
        position: 'bottom-left',
        theme: 'studio-dark',
        durationSeconds: 6,
        maxVisible: 3,
        showTimestamp: true,
        showRoleLabel: true
      };
      let language = 'en';

      const ROLES = {
        en: { viewer: 'Viewer', subscriber: 'Subscriber', moderator: 'Moderator', streamer: 'Streamer', priority: 'Priority' },
        pt: { viewer: 'Espectador', subscriber: 'Inscrito', moderator: 'Moderador', streamer: 'Streamer', priority: 'Prioridade' }
      };

      function clamp(val, min, max, fallback) {
        return Number.isFinite(val) ? Math.max(min, Math.min(max, val)) : fallback;
      }

      function formatTime(ts) {
        const d = new Date(ts || Date.now());
        return [d.getHours(), d.getMinutes(), d.getSeconds()]
          .map(function (n) { return String(n).padStart(2, '0'); })
          .join(':');
      }

      function createPlatformSvg(platform) {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('width', '15');
        svg.setAttribute('height', '15');
        svg.setAttribute('aria-hidden', 'true');
        const path = document.createElementNS(ns, 'path');
        if (platform === 'twitch') {
          svg.setAttribute('fill', '#a970ff');
          path.setAttribute('d', 'M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z');
        } else if (platform === 'youtube') {
          svg.setAttribute('fill', '#ff4444');
          path.setAttribute('d', 'M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z');
        } else if (platform === 'kick') {
          svg.setAttribute('fill', '#53fc18');
          path.setAttribute('d', 'M1.333 0h8v5.333H12V2.667h2.667V0h8v8H20v2.667h-2.667v2.666H20V16h2.667v8h-8v-2.667H12v-2.666H9.333V24h-8Z');
        } else {
          svg.setAttribute('fill', 'none');
          svg.setAttribute('stroke', 'currentColor');
          svg.setAttribute('stroke-width', '2');
          svg.setAttribute('stroke-linecap', 'round');
          svg.setAttribute('stroke-linejoin', 'round');
          path.setAttribute('d', 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0');
        }
        svg.appendChild(path);
        return svg;
      }

      function appendRichText(parent, text, emotes) {
        const src = String(text || '');
        if (!Array.isArray(emotes) || emotes.length === 0) {
          parent.textContent = src;
          return;
        }
        const sorted = emotes
          .filter(function (e) {
            return e && typeof e.start === 'number' && typeof e.end === 'number' && e.end >= e.start && typeof e.url === 'string' && e.url.startsWith('https://');
          })
          .sort(function (a, b) { return a.start - b.start; });
        let cursor = 0;
        for (let i = 0; i < sorted.length; i++) {
          const e = sorted[i];
          if (e.start < cursor || e.start >= src.length) continue;
          if (e.start > cursor) {
            parent.appendChild(document.createTextNode(src.slice(cursor, e.start)));
          }
          const img = document.createElement('img');
          img.className = 'emote';
          img.src = e.url;
          img.alt = src.slice(e.start, e.end + 1) || 'emote';
          img.decoding = 'async';
          parent.appendChild(img);
          cursor = e.end + 1;
        }
        if (cursor < src.length) {
          parent.appendChild(document.createTextNode(src.slice(cursor)));
        }
      }

      function buildCard(alert, isCustom) {
        const isPriority = alert.tier === 'priority';
        const card = document.createElement('article');
        const theme = config.theme || 'studio-dark';
        card.className = 'card theme-' + theme + (isPriority ? ' priority' : '') + (isCustom ? ' custom-width' : '');

        const header = document.createElement('div');
        header.className = 'card-header';

        const authorWrap = document.createElement('div');
        authorWrap.className = 'author-wrap';

        const iconBox = document.createElement('span');
        iconBox.className = 'icon-box' + (!alert.platform && isPriority ? ' priority-sys' : '');
        iconBox.appendChild(createPlatformSvg(alert.platform));

        const author = document.createElement('span');
        author.className = 'author';
        author.textContent = String(alert.author || '');

        authorWrap.appendChild(iconBox);
        authorWrap.appendChild(author);
        header.appendChild(authorWrap);

        if (config.showRoleLabel || config.showTimestamp) {
          const meta = document.createElement('div');
          meta.className = 'meta';
          const dict = ROLES[language === 'pt' ? 'pt' : 'en'];
          if (config.showRoleLabel) {
            const roleSpan = document.createElement('span');
            if (isPriority) {
              roleSpan.className = 'priority-label';
              roleSpan.textContent = dict.priority;
            } else {
              roleSpan.textContent = dict[alert.role] || dict.viewer;
            }
            meta.appendChild(roleSpan);
          }
          if (config.showRoleLabel && config.showTimestamp) {
            const dot = document.createElement('span');
            dot.textContent = '·';
            dot.setAttribute('aria-hidden', 'true');
            meta.appendChild(dot);
          }
          if (config.showTimestamp) {
            const time = document.createElement('span');
            time.className = 'time';
            time.textContent = formatTime(alert.createdAt);
            meta.appendChild(time);
          }
          header.appendChild(meta);
        }

        const body = document.createElement('p');
        body.className = 'body';
        if (typeof alert.bits === 'number' && alert.bits > 0) {
          const bits = document.createElement('span');
          bits.className = 'bits';
          bits.textContent = alert.bits.toLocaleString(language === 'pt' ? 'pt-BR' : 'en-US') + ' bits';
          body.appendChild(bits);
        }
        const textSpan = document.createElement('span');
        appendRichText(textSpan, alert.text, alert.emotes);
        body.appendChild(textSpan);

        card.appendChild(header);
        card.appendChild(body);
        return card;
      }

      function render() {
        const isCustom = config.position === 'custom';
        layer.innerHTML = '';
        if (alerts.length === 0) return;

        if (isCustom) {
          layer.className = 'layer pos-custom';
          const pos = config.customPosition || { x: 50, y: 50 };
          const x = clamp(pos.x, 0, 100, 50);
          const y = clamp(pos.y, 0, 100, 50);
          const width = clamp(config.customWidth, 220, 760, 390);
          const scale = clamp(config.customScale, 0.65, 1.8, 1);

          const anchor = document.createElement('div');
          anchor.className = 'custom-anchor';
          anchor.style.left = x + '%';
          anchor.style.top = y + '%';
          anchor.style.width = width + 'px';
          anchor.style.transform = 'translate(-' + x + '%, -' + y + '%) scale(' + scale + ')';
          anchor.style.transformOrigin = x + '% ' + y + '%';
          anchor.style.flexDirection = y > 50 ? 'column-reverse' : 'column';
          anchor.style.alignItems = x < 33.3 ? 'flex-start' : x > 66.7 ? 'flex-end' : 'center';

          for (let i = 0; i < alerts.length; i++) {
            anchor.appendChild(buildCard(alerts[i], true));
          }
          layer.appendChild(anchor);
          return;
        }

        const posClass = ['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(config.position)
          ? config.position
          : 'bottom-left';
        layer.className = 'layer pos-' + posClass;
        for (let i = 0; i < alerts.length; i++) {
          layer.appendChild(buildCard(alerts[i], false));
        }
      }

      function applyState(data) {
        if (!data || typeof data !== 'object') return;
        if (data.appTheme) {
          document.documentElement.setAttribute('data-app-theme', data.appTheme);
        }
        if (data.language) language = data.language;
        if (data.config && typeof data.config === 'object') config = data.config;
        if (Array.isArray(data.activeAlerts)) {
          alerts = data.activeAlerts;
        }
        render();
      }

      function addAlert(alert) {
        if (!alert || !alert.id) return;
        const limit = clamp(Math.round(config.maxVisible || 3), 1, 8, 3);
        alerts = alerts.filter(function (a) { return a.id !== alert.id; });
        alerts.push(alert);
        if (alerts.length > limit) {
          alerts = alerts.slice(alerts.length - limit);
        }
        render();
      }

      setInterval(function () {
        if (alerts.length === 0) return;
        const now = Date.now();
        const next = alerts.filter(function (a) {
          return !a.expiresAt || a.expiresAt <= 0 || a.expiresAt > now;
        });
        if (next.length !== alerts.length) {
          alerts = next;
          render();
        }
      }, 200);

      const params = new URLSearchParams(window.location.search);
      if (params.get('preview') === '1') {
        addAlert({
          id: 'obs-preview',
          author: 'NotifyChat',
          text: 'OBS Browser Source connected!',
          role: 'streamer',
          tier: 'priority',
          createdAt: Date.now(),
          expiresAt: 0
        });
      }

      const es = new EventSource('/events');
      es.addEventListener('state', function (evt) {
        try { applyState(JSON.parse(evt.data)); } catch (_) {}
      });
      es.addEventListener('config', function (evt) {
        try { applyState(JSON.parse(evt.data)); } catch (_) {}
      });
      es.addEventListener('alert', function (evt) {
        try { addAlert(JSON.parse(evt.data)); } catch (_) {}
      });
      es.addEventListener('clear', function () {
        alerts = [];
        render();
      });
    })();
  </script>
</body>
</html>
"##;
