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

    if let Ok(Some(monitor)) = app.primary_monitor() {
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
    let _ = window.set_ignore_cursor_events(true);
    let _ = window.set_focusable(false);
    let _ = window.set_always_on_top(true);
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
        let mut pending = state
            .pending
            .lock()
            .map_err(|_| "toast state is unavailable".to_string())?;
        *pending = Some(payload.clone());
    }

    window
        .emit("overlay-toast", payload)
        .map_err(|e| e.to_string())?;
    window.show().map_err(|e| e.to_string())?;
    window
        .set_always_on_top(true)
        .map_err(|e| e.to_string())?;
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
async fn hide_overlay_toast(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("alert-toast") {
        window.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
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

            Command::new("sh")
                .args([
                    "-c",
                    "sleep 1; cp -f \"$1\" \"$2\" && chmod +x \"$2\" && nohup \"$2\" >/dev/null 2>&1 &",
                    "_",
                ])
                .arg(&temp_path)
                .arg(&appimage_path)
                .spawn()
                .map_err(|e| e.to_string())?;

            app.state::<TrayState>()
                .is_quitting
                .store(true, Ordering::SeqCst);
            app.exit(0);
            return Ok(());
        }

        if safe_name.ends_with(".deb") {
            Command::new("sh")
                .args([
                    "-c",
                    "sleep 1; pkexec sh -c 'dpkg -i \"$1\" || apt-get install -f -y' _ \"$1\" && nohup \"$2\" >/dev/null 2>&1 &",
                    "_",
                ])
                .arg(&temp_path)
                .arg(&current_exe)
                .spawn()
                .map_err(|e| e.to_string())?;

            app.state::<TrayState>()
                .is_quitting
                .store(true, Ordering::SeqCst);
            app.exit(0);
            return Ok(());
        }

        if safe_name.ends_with(".rpm") {
            Command::new("sh")
                .args([
                    "-c",
                    "sleep 1; pkexec rpm -Uvh --replacepkgs \"$1\" && nohup \"$2\" >/dev/null 2>&1 &",
                    "_",
                ])
                .arg(&temp_path)
                .arg(&current_exe)
                .spawn()
                .map_err(|e| e.to_string())?;

            app.state::<TrayState>()
                .is_quitting
                .store(true, Ordering::SeqCst);
            app.exit(0);
            return Ok(());
        }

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
            take_pending_toast,
            hide_overlay_toast,
            set_tray_language,
            get_update_platform_info,
            install_release_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running NotifyChat desktop application");
}
