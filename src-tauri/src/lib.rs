use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

#[tauri::command]
fn open_alert_hud(app: AppHandle) -> Result<(), String> {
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
    .build()
    .map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
fn set_hud_always_on_top(window: WebviewWindow, always_on_top: bool) -> Result<(), String> {
    window
        .set_always_on_top(always_on_top)
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            open_alert_hud,
            set_hud_always_on_top
        ])
        .run(tauri::generate_context!())
        .expect("error while running NotifyChat desktop application");
}
