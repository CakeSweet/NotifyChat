use std::io::Write;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use serde::Serialize;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdatePlatformInfo {
    os: &'static str,
    arch: &'static str,
    package_kind: &'static str,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ReleaseUpdateProgress {
    stage: &'static str,
    percent: u8,
}

struct ToastState {
    pending: Mutex<Option<serde_json::Value>>,
    pending_reposition: Mutex<Option<serde_json::Value>>,
    repositioning: AtomicBool,
    generation: std::sync::atomic::AtomicU64,
}

struct TrayState {
    is_quitting: AtomicBool,
    open_item: MenuItem<tauri::Wry>,
    quit_item: MenuItem<tauri::Wry>,
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[tauri::command]
fn set_tray_language(state: tauri::State<'_, TrayState>, language: String) -> Result<(), String> {
    let (open_label, quit_label) = if language == "pt" {
        ("Abrir NotifyChat", "Sair do NotifyChat")
    } else {
        ("Open NotifyChat", "Quit NotifyChat")
    };
    state
        .open_item
        .set_text(open_label)
        .map_err(|e| e.to_string())?;
    state
        .quit_item
        .set_text(quit_label)
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn get_target_monitor(app: &AppHandle) -> Option<tauri::Monitor> {
    if let Ok(Some(monitor)) = app.primary_monitor() {
        return Some(monitor);
    }
    if let Some(main_window) = app.get_webview_window("main") {
        if let Ok(Some(monitor)) = main_window.current_monitor() {
            return Some(monitor);
        }
    }
    app.available_monitors()
        .ok()
        .and_then(|mut monitors| monitors.drain(..).next())
}

fn sync_toast_interactive_style(app: &AppHandle, window: &WebviewWindow, interactive: bool, show: bool) {
    if let Some(monitor) = get_target_monitor(app) {
        let size = *monitor.size();
        let position = *monitor.position();
        let pos_changed = window
            .outer_position()
            .map(|cur| cur.x != position.x || cur.y != position.y)
            .unwrap_or(true);
        let size_changed = window
            .outer_size()
            .map(|cur| cur.width != size.width || cur.height != size.height)
            .unwrap_or(true);
        if pos_changed {
            let _ = window.set_position(tauri::Position::Physical(position));
        }
        if size_changed {
            let _ = window.set_size(tauri::Size::Physical(size));
        }
    }

    let _ = window.set_skip_taskbar(true);
    let _ = window.set_always_on_top(true);

    #[cfg(target_os = "linux")]
    {
        if show {
            let _ = window.show();
            // On GTK/XWayland (e.g. KDE Plasma KWin), apply stacking and input region after mapping
            let _ = window.set_always_on_top(true);
            let _ = window.set_ignore_cursor_events(!interactive);
            let _ = window.set_focusable(interactive);
            if interactive {
                let _ = window.set_focus();
            }
        } else if window.is_visible().unwrap_or(false) {
            let _ = window.set_always_on_top(true);
            let _ = window.set_ignore_cursor_events(!interactive);
            let _ = window.set_focusable(interactive);
        }
    }

    #[cfg(not(target_os = "linux"))]
    {
        let _ = window.set_ignore_cursor_events(!interactive);
        let _ = window.set_focusable(interactive);

        if show {
            let _ = window.show();
            if interactive {
                let _ = window.set_focus();
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        if let Ok(hwnd) = window.hwnd() {
            const GWL_EXSTYLE: i32 = -20;
            const WS_EX_LAYERED: isize = 0x00080000;
            const WS_EX_TRANSPARENT: isize = 0x00000020;
            const WS_EX_TOPMOST: isize = 0x00000008;
            const WS_EX_TOOLWINDOW: isize = 0x00000080;
            const WS_EX_NOACTIVATE: isize = 0x08000000;
            const HWND_TOPMOST: isize = -1;
            const SWP_NOSIZE: u32 = 0x0001;
            const SWP_NOMOVE: u32 = 0x0002;
            const SWP_NOACTIVATE: u32 = 0x0010;
            const SWP_SHOWWINDOW: u32 = 0x0040;
            const SWP_NOOWNERZORDER: u32 = 0x0200;
            const SWP_FRAMECHANGED: u32 = 0x0020;

            extern "system" {
                fn GetWindowLongPtrW(hwnd: *mut std::ffi::c_void, index: i32) -> isize;
                fn SetWindowLongPtrW(
                    hwnd: *mut std::ffi::c_void,
                    index: i32,
                    new_long: isize,
                ) -> isize;
                fn SetWindowPos(
                    hwnd: *mut std::ffi::c_void,
                    insert_after: *mut std::ffi::c_void,
                    x: i32,
                    y: i32,
                    cx: i32,
                    cy: i32,
                    flags: u32,
                ) -> i32;
            }

            let raw = hwnd.0 as *mut std::ffi::c_void;
            unsafe {
                let current_style = GetWindowLongPtrW(raw, GWL_EXSTYLE);
                let desired_style = if interactive {
                    (current_style | WS_EX_LAYERED | WS_EX_TOPMOST | WS_EX_TOOLWINDOW)
                        & !(WS_EX_TRANSPARENT | WS_EX_NOACTIVATE)
                } else {
                    current_style
                        | WS_EX_LAYERED
                        | WS_EX_TRANSPARENT
                        | WS_EX_TOPMOST
                        | WS_EX_TOOLWINDOW
                        | WS_EX_NOACTIVATE
                };
                let mut flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOOWNERZORDER;
                if !interactive {
                    flags |= SWP_NOACTIVATE;
                }
                if show {
                    flags |= SWP_SHOWWINDOW;
                }
                if desired_style != current_style {
                    SetWindowLongPtrW(raw, GWL_EXSTYLE, desired_style);
                    flags |= SWP_FRAMECHANGED;
                }
                SetWindowPos(raw, HWND_TOPMOST as *mut std::ffi::c_void, 0, 0, 0, 0, flags);
            }
        }
    }
}

fn sync_toast_geometry_and_topmost(app: &AppHandle, window: &WebviewWindow, show: bool) {
    let interactive = app.state::<ToastState>().repositioning.load(Ordering::SeqCst);
    sync_toast_interactive_style(app, window, interactive, show);
}

fn create_toast_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    if let Some(existing) = app.get_webview_window("alert-toast") {
        return Ok(existing);
    }

    let mut builder = WebviewWindowBuilder::new(
        app,
        "alert-toast",
        WebviewUrl::App("index.html?view=toast".into()),
    )
    .title("NotifyChat Alert Overlay")
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(false)
    .shadow(false)
    .focused(false)
    .visible(false);

    if let Some(monitor) = get_target_monitor(app) {
        let scale = monitor.scale_factor();
        let size = monitor.size();
        let position = monitor.position();
        builder = builder
            .inner_size(size.width as f64 / scale, size.height as f64 / scale)
            .position(position.x as f64 / scale, position.y as f64 / scale);
    } else {
        builder = builder.inner_size(1920.0, 1080.0);
    }

    let window = builder.build().map_err(|e| e.to_string())?;
    sync_toast_geometry_and_topmost(app, &window, false);
    Ok(window)
}

#[tauri::command]
async fn open_alert_hud(app: AppHandle) -> Result<(), String> {
    if let Some(existing) = app.get_webview_window("alert-hud") {
        let _ = existing.show();
        let _ = existing.unminimize();
        existing.set_focus().map_err(|e| e.to_string())?;
        return Ok(());
    }

    WebviewWindowBuilder::new(
        &app,
        "alert-hud",
        WebviewUrl::App("index.html?view=overlay".into()),
    )
    .title("NotifyChat Alert HUD")
    .decorations(false)
    .inner_size(480.0, 620.0)
    .min_inner_size(360.0, 320.0)
    .resizable(true)
    .theme(Some(tauri::Theme::Dark))
    .build()
    .map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
async fn set_hud_always_on_top(
    window: WebviewWindow,
    always_on_top: bool,
) -> Result<(), String> {
    window
        .set_always_on_top(always_on_top)
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn show_overlay_toast(
    app: AppHandle,
    payload: serde_json::Value,
) -> Result<(), String> {
    let window = match app.get_webview_window("alert-toast") {
        Some(existing) => existing,
        None => create_toast_window(&app)?,
    };

    {
        let state = app.state::<ToastState>();
        state.generation.fetch_add(1, Ordering::SeqCst);
        let mut pending = state
            .pending
            .lock()
            .map_err(|_| "toast state is unavailable".to_string())?;
        *pending = Some(payload.clone());
    }

    sync_toast_geometry_and_topmost(&app, &window, true);
    window
        .emit("overlay-toast", payload)
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn keep_overlay_toast_on_top(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("alert-toast") {
        if window.is_visible().unwrap_or(false) {
            sync_toast_geometry_and_topmost(&app, &window, false);
        }
    }
    Ok(())
}

#[tauri::command]
async fn take_pending_toast(app: AppHandle) -> Result<Option<serde_json::Value>, String> {
    let state = app.state::<ToastState>();
    let mut pending = state
        .pending
        .lock()
        .map_err(|_| "toast state is unavailable".to_string())?;
    Ok(pending.take())
}

#[tauri::command]
async fn hide_overlay_toast(app: AppHandle, expected_generation: Option<u64>) -> Result<(), String> {
    let state = app.state::<ToastState>();
    if state.repositioning.load(Ordering::SeqCst) {
        return Ok(());
    }
    if let Some(gen) = expected_generation {
        if state.generation.load(Ordering::SeqCst) != gen {
            return Ok(());
        }
    }
    if let Some(window) = app.get_webview_window("alert-toast") {
        window.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn get_toast_generation(app: AppHandle) -> u64 {
    app.state::<ToastState>().generation.load(Ordering::SeqCst)
}

#[tauri::command]
async fn start_overlay_reposition(
    app: AppHandle,
    payload: serde_json::Value,
) -> Result<(), String> {
    let window = match app.get_webview_window("alert-toast") {
        Some(existing) => existing,
        None => create_toast_window(&app)?,
    };

    {
        let state = app.state::<ToastState>();
        state.repositioning.store(true, Ordering::SeqCst);
        let mut pending = state
            .pending_reposition
            .lock()
            .map_err(|_| "toast state is unavailable".to_string())?;
        *pending = Some(payload.clone());
    }

    sync_toast_interactive_style(&app, &window, true, true);
    window
        .emit("overlay-reposition-start", payload)
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn take_pending_reposition(app: AppHandle) -> Result<Option<serde_json::Value>, String> {
    let state = app.state::<ToastState>();
    let mut pending = state
        .pending_reposition
        .lock()
        .map_err(|_| "toast state is unavailable".to_string())?;
    Ok(pending.take())
}

#[tauri::command]
async fn finish_overlay_reposition(
    app: AppHandle,
    custom_position: Option<serde_json::Value>,
    has_active_alerts: bool,
) -> Result<(), String> {
    {
        let state = app.state::<ToastState>();
        state.repositioning.store(false, Ordering::SeqCst);
        let lock_result = state.pending_reposition.lock();
        if let Ok(mut pending) = lock_result {
            *pending = None;
        }
    }

    if let Some(window) = app.get_webview_window("alert-toast") {
        sync_toast_interactive_style(&app, &window, false, false);
        if !has_active_alerts {
            let _ = window.hide();
        }
    }

    if let Some(main_window) = app.get_webview_window("main") {
        let _ = main_window.emit("overlay-reposition-result", custom_position);
        let _ = main_window.set_focus();
    }

    Ok(())
}

fn is_allowed_youtube_url(url: &str) -> bool {
    url.starts_with("https://www.youtube.com/") || url.starts_with("https://youtube.com/")
}

#[tauri::command]
async fn youtube_fetch_page(url: String) -> Result<String, String> {
    if !is_allowed_youtube_url(&url) {
        return Err("Untrusted YouTube URL".to_string());
    }
    let client = reqwest::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")
        .build()
        .map_err(|e| e.to_string())?;
    let response = client
        .get(&url)
        .header("Accept-Language", "en-US,en;q=0.9")
        .header("Cookie", "SOCS=CAI; CONSENT=YES+cb.20210328-17-p0.en+FX+999")
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("HTTP {}", response.status()));
    }
    response.text().await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn youtube_fetch_live_chat(api_key: String, body_json: String) -> Result<String, String> {
    if api_key.len() < 20
        || api_key.len() > 80
        || !api_key
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err("Invalid YouTube API key".to_string());
    }
    let url = format!(
        "https://www.youtube.com/youtubei/v1/live_chat/get_live_chat?key={}",
        api_key
    );
    let client = reqwest::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")
        .build()
        .map_err(|e| e.to_string())?;
    let response = client
        .post(&url)
        .header("Content-Type", "application/json")
        .header("Accept-Language", "en-US,en;q=0.9")
        .header("Origin", "https://www.youtube.com")
        .body(body_json)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("HTTP {}", response.status()));
    }
    response.text().await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn kick_fetch_channel(slug: String) -> Result<String, String> {
    let cleaned = slug.trim().to_ascii_lowercase();
    if cleaned.is_empty()
        || cleaned.len() > 50
        || !cleaned
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err("Invalid Kick channel name".to_string());
    }
    let url = format!("https://kick.com/api/v2/channels/{}", cleaned);
    let referer = format!("https://kick.com/{}", cleaned);
    let client = reqwest::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")
        .build()
        .map_err(|e| e.to_string())?;
    let response = client
        .get(&url)
        .header("Accept", "application/json")
        .header("Referer", referer)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("HTTP {}", response.status()));
    }
    response.text().await.map_err(|e| e.to_string())
}

#[tauri::command]
fn get_update_platform_info() -> UpdatePlatformInfo {
    let os = if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "linux") {
        "linux"
    } else {
        "other"
    };

    let arch = if cfg!(target_arch = "aarch64") {
        "arm64"
    } else {
        "x64"
    };

    let package_kind = if cfg!(target_os = "windows") {
        "exe"
    } else if cfg!(target_os = "linux") {
        if std::env::var_os("APPIMAGE").is_some() {
            "appimage"
        } else if std::path::Path::new("/etc/debian_version").exists() {
            "deb"
        } else if std::path::Path::new("/etc/redhat-release").exists()
            || std::path::Path::new("/etc/fedora-release").exists()
        {
            "rpm"
        } else {
            "appimage"
        }
    } else {
        "unknown"
    };

    UpdatePlatformInfo {
        os,
        arch,
        package_kind,
    }
}

#[tauri::command]
async fn fetch_latest_release() -> Result<String, String> {
    let client = reqwest::Client::builder()
        .user_agent("NotifyChat-Updater/1.0")
        .build()
        .map_err(|e| e.to_string())?;
    let response = client
        .get("https://api.github.com/repos/CakeSweet/NotifyChat/releases/latest")
        .header("Accept", "application/vnd.github+json")
        .header("Cache-Control", "no-cache")
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("HTTP {}", response.status()));
    }
    response.text().await.map_err(|e| e.to_string())
}

#[cfg(target_os = "linux")]
fn linux_command_exists(name: &str) -> bool {
    std::env::var_os("PATH")
        .map(|paths| {
            std::env::split_paths(&paths).any(|dir| dir.join(name).is_file())
        })
        .unwrap_or(false)
}

#[cfg(target_os = "linux")]
fn spawn_linux_detached(
    script: &str,
    installer: &std::ffi::OsStr,
    target: &std::ffi::OsStr,
) -> Result<(), String> {
    let mut cmd = if linux_command_exists("setsid") {
        let mut c = Command::new("setsid");
        c.args(["sh", "-c", script, "_"]);
        c
    } else {
        let mut c = Command::new("sh");
        c.args(["-c", script, "_"]);
        c
    };
    cmd.arg(installer)
        .arg(target)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null());
    cmd.spawn().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn install_release_update(
    app: AppHandle,
    url: String,
    file_name: String,
) -> Result<(), String> {
    if !url.starts_with("https://github.com/CakeSweet/NotifyChat/releases/download/") {
        return Err("Untrusted update download URL".to_string());
    }

    let safe_name = std::path::Path::new(&file_name)
        .file_name()
        .and_then(|n| n.to_str())
        .filter(|n| !n.is_empty() && !n.contains(".."))
        .ok_or_else(|| "Invalid installer filename".to_string())?
        .to_string();

    let temp_path = std::env::temp_dir().join(format!("notifychat-update-{}", safe_name));

    let client = reqwest::Client::builder()
        .user_agent("NotifyChat-Updater/1.0")
        .build()
        .map_err(|e| e.to_string())?;

    let mut response = client.get(&url).send().await.map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("HTTP {}", response.status()));
    }

    let total = response.content_length().unwrap_or(0);
    let mut downloaded: u64 = 0;

    {
        let mut file = std::fs::File::create(&temp_path).map_err(|e| e.to_string())?;
        while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
            file.write_all(&chunk).map_err(|e| e.to_string())?;
            downloaded += chunk.len() as u64;
            let percent = if total > 0 {
                ((downloaded.saturating_mul(100) / total).min(99)) as u8
            } else {
                0
            };
            let _ = app.emit(
                "release-update-progress",
                ReleaseUpdateProgress {
                    stage: "downloading",
                    percent,
                },
            );
        }
        file.flush().map_err(|e| e.to_string())?;
    }

    let _ = app.emit(
        "release-update-progress",
        ReleaseUpdateProgress {
            stage: "installing",
            percent: 100,
        },
    );

    let current_exe = std::env::current_exe().map_err(|e| e.to_string())?;

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;

        Command::new("powershell")
            .args([
                "-NoProfile",
                "-WindowStyle",
                "Hidden",
                "-Command",
                "Start-Sleep -Milliseconds 1200; Start-Process -FilePath $env:NOTIFYCHAT_INSTALLER -ArgumentList '/S' -Wait; if (Test-Path $env:NOTIFYCHAT_EXE) { Start-Process -FilePath $env:NOTIFYCHAT_EXE }",
            ])
            .env("NOTIFYCHAT_INSTALLER", &temp_path)
            .env("NOTIFYCHAT_EXE", &current_exe)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| e.to_string())?;

        app.state::<TrayState>()
            .is_quitting
            .store(true, Ordering::SeqCst);
        app.exit(0);
        return Ok(());
    }

    #[cfg(target_os = "linux")]
    {
        use std::os::unix::fs::PermissionsExt;

        if let Some(appimage_path) = std::env::var_os("APPIMAGE") {
            let mut perms = std::fs::metadata(&temp_path)
                .map_err(|e| e.to_string())?
                .permissions();
            perms.set_mode(0o755);
            std::fs::set_permissions(&temp_path, perms).map_err(|e| e.to_string())?;

            spawn_linux_detached(
                "sleep 1; status=0; cp -f \"$1\" \"$2.new\" && chmod +x \"$2.new\" && mv -f \"$2.new\" \"$2\" || status=$?; rm -f \"$1\"; if [ \"$status\" -eq 0 ]; then nohup \"$2\" </dev/null >/dev/null 2>&1 & else rm -f \"$2.new\"; fi",
                temp_path.as_os_str(),
                appimage_path.as_os_str(),
            )?;

            app.state::<TrayState>()
                .is_quitting
                .store(true, Ordering::SeqCst);
            app.exit(0);
            return Ok(());
        }

        if safe_name.ends_with(".deb") {
            if !linux_command_exists("pkexec") {
                let _ = std::fs::remove_file(&temp_path);
                return Err("pkexec is not available to install .deb packages".to_string());
            }

            spawn_linux_detached(
                "sleep 1; status=0; pkexec sh -c 'dpkg -i \"$1\" || apt-get install -f -y' _ \"$1\" || status=$?; rm -f \"$1\"; if [ \"$status\" -eq 0 ]; then nohup \"$2\" </dev/null >/dev/null 2>&1 & fi",
                temp_path.as_os_str(),
                current_exe.as_os_str(),
            )?;

            app.state::<TrayState>()
                .is_quitting
                .store(true, Ordering::SeqCst);
            app.exit(0);
            return Ok(());
        }

        if safe_name.ends_with(".rpm") {
            if !linux_command_exists("pkexec") {
                let _ = std::fs::remove_file(&temp_path);
                return Err("pkexec is not available to install .rpm packages".to_string());
            }

            spawn_linux_detached(
                "sleep 1; status=0; pkexec sh -c 'rpm -Uvh --replacepkgs \"$1\" || { command -v dnf >/dev/null 2>&1 && dnf install -y \"$1\"; }' _ \"$1\" || status=$?; rm -f \"$1\"; if [ \"$status\" -eq 0 ]; then nohup \"$2\" </dev/null >/dev/null 2>&1 & fi",
                temp_path.as_os_str(),
                current_exe.as_os_str(),
            )?;

            app.state::<TrayState>()
                .is_quitting
                .store(true, Ordering::SeqCst);
            app.exit(0);
            return Ok(());
        }

        let _ = std::fs::remove_file(&temp_path);
        return Err("Unsupported Linux installer package".to_string());
    }

    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        let _ = (temp_path, current_exe);
        Err("Auto-update is only supported on Windows and Linux".to_string())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }));
    }

    builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init())
        .manage(ToastState {
            pending: Mutex::new(None),
            pending_reposition: Mutex::new(None),
            repositioning: AtomicBool::new(false),
            generation: std::sync::atomic::AtomicU64::new(0),
        })
        .setup(|app| {
            let handle = app.handle().clone();

            let open_item =
                MenuItem::with_id(&handle, "open", "Open NotifyChat", true, None::<&str>)?;
            let quit_item =
                MenuItem::with_id(&handle, "quit", "Quit NotifyChat", true, None::<&str>)?;
            let tray_menu = Menu::with_items(&handle, &[&open_item, &quit_item])?;

            app.manage(TrayState {
                is_quitting: AtomicBool::new(false),
                open_item,
                quit_item,
            });

            let mut tray_builder = TrayIconBuilder::with_id("notifychat-tray")
                .menu(&tray_menu)
                .tooltip("NotifyChat")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => show_main_window(app),
                    "quit" => {
                        app.state::<TrayState>()
                            .is_quitting
                            .store(true, Ordering::SeqCst);
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| match event {
                    TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    }
                    | TrayIconEvent::DoubleClick {
                        button: MouseButton::Left,
                        ..
                    } => {
                        show_main_window(tray.app_handle());
                    }
                    _ => {}
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }

            tray_builder.build(app)?;

            if let Err(err) = create_toast_window(&handle) {
                eprintln!("Failed to initialize alert toast window: {err}");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    let app = window.app_handle();
                    let state = app.state::<TrayState>();
                    if !state.is_quitting.load(Ordering::SeqCst) {
                        api.prevent_close();
                        let _ = window.hide();
                        let _ = app.emit("notifychat://minimized-to-tray", ());
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            open_alert_hud,
            set_hud_always_on_top,
            show_overlay_toast,
            keep_overlay_toast_on_top,
            get_toast_generation,
            take_pending_toast,
            hide_overlay_toast,
            start_overlay_reposition,
            take_pending_reposition,
            finish_overlay_reposition,
            set_tray_language,
            youtube_fetch_page,
            youtube_fetch_live_chat,
            kick_fetch_channel,
            get_update_platform_info,
            fetch_latest_release,
            install_release_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running NotifyChat desktop application");
}
