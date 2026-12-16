use std::sync::Mutex;
use tauri::{
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};

struct ToastState {
    pending: Mutex<Option<serde_json::Value>>,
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init())
        .manage(ToastState {
            pending: Mutex::new(None),
        })
        .setup(|app| {
            let handle = app.handle().clone();
            if let Err(err) = create_toast_window(&handle) {
                eprintln!("Failed to initialize alert toast window: {err}");
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            open_alert_hud,
            set_hud_always_on_top,
            show_overlay_toast,
            take_pending_toast,
            hide_overlay_toast
        ])
        .run(tauri::generate_context!())
        .expect("error while running NotifyChat desktop application");
}
