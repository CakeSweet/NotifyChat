mod obs_server;

use std::io::Write;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use obs_server::ObsOverlayState;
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
    #[cfg(target_os = "linux")]
    override_redirect: AtomicBool,
    #[cfg(target_os = "windows")]
    win_interactive_mode: std::sync::atomic::AtomicU8,
    generation: std::sync::atomic::AtomicU64,
}

struct TrayState {
    is_quitting: AtomicBool,
    open_item: MenuItem<tauri::Wry>,
    quit_item: MenuItem<tauri::Wry>,
}

struct KickStreamState {
    stop_flag: Mutex<Option<Arc<AtomicBool>>>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct KickStreamStatusEvent {
    state: &'static str,
    input: String,
    channel: String,
    chatroom_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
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

fn get_toast_bounds(
    monitor: &tauri::Monitor,
) -> (tauri::PhysicalPosition<i32>, tauri::PhysicalSize<u32>) {
    let work = monitor.work_area();
    if work.size.width > 0 && work.size.height > 0 {
        (work.position, work.size)
    } else {
        (*monitor.position(), *monitor.size())
    }
}

#[cfg(target_os = "linux")]
fn is_linux_x11() -> bool {
    if let Ok(backend) = std::env::var("GDK_BACKEND") {
        if let Some(first) = backend.split(',').next() {
            let trimmed = first.trim();
            if trimmed.eq_ignore_ascii_case("x11") {
                return true;
            }
            if trimmed.eq_ignore_ascii_case("wayland") {
                return false;
            }
        }
    }
    std::env::var_os("WAYLAND_DISPLAY").is_none() && std::env::var_os("DISPLAY").is_some()
}

#[cfg(target_os = "windows")]
fn windows_get_foreground_fullscreen_bounds(
    app: &AppHandle,
    window: &WebviewWindow,
) -> Option<(tauri::PhysicalPosition<i32>, tauri::PhysicalSize<u32>)> {
    #[repr(C)]
    struct WinRect {
        left: i32,
        top: i32,
        right: i32,
        bottom: i32,
    }

    extern "system" {
        fn GetForegroundWindow() -> *mut std::ffi::c_void;
        fn GetWindowRect(hwnd: *mut std::ffi::c_void, rect: *mut WinRect) -> i32;
        fn GetClassNameW(
            hwnd: *mut std::ffi::c_void,
            class_name: *mut u16,
            max_count: i32,
        ) -> i32;
    }

    let own_hwnd = window
        .hwnd()
        .map(|h| h.0 as *mut std::ffi::c_void)
        .unwrap_or(std::ptr::null_mut());

    unsafe {
        let fg = GetForegroundWindow();
        if fg.is_null() || fg == own_hwnd {
            return None;
        }

        let mut class_buf = [0u16; 64];
        let class_len = GetClassNameW(fg, class_buf.as_mut_ptr(), class_buf.len() as i32);
        if class_len > 0 && (class_len as usize) <= class_buf.len() {
            let class_name = String::from_utf16_lossy(&class_buf[..class_len as usize]);
            if matches!(
                class_name.as_str(),
                "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd"
            ) {
                return None;
            }
        }

        let mut rect = WinRect {
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
        };
        if GetWindowRect(fg, &mut rect) == 0 {
            return None;
        }

        let monitors = app.available_monitors().ok()?;
        for monitor in monitors {
            let mon_pos = monitor.position();
            let mon_size = monitor.size();
            let mon_left = mon_pos.x;
            let mon_top = mon_pos.y;
            let mon_right = mon_left.saturating_add(mon_size.width as i32);
            let mon_bottom = mon_top.saturating_add(mon_size.height as i32);

            if rect.left <= mon_left + 2
                && rect.top <= mon_top + 2
                && rect.right >= mon_right - 2
                && rect.bottom >= mon_bottom - 2
            {
                // Leave 1px off the bottom edge so Windows DWM does not classify the
                // transparent WebView2 overlay itself as a competing fullscreen swapchain.
                let safe_height = mon_size.height.saturating_sub(1).max(1);
                return Some((
                    *mon_pos,
                    tauri::PhysicalSize::new(mon_size.width, safe_height),
                ));
            }
        }

        None
    }
}

#[cfg(target_os = "windows")]
unsafe fn windows_is_fg_above(
    own_hwnd: *mut std::ffi::c_void,
    fg_hwnd: *mut std::ffi::c_void,
) -> bool {
    const GW_HWNDNEXT: u32 = 2;
    extern "system" {
        fn GetWindow(hwnd: *mut std::ffi::c_void, cmd: u32) -> *mut std::ffi::c_void;
    }

    if fg_hwnd.is_null() || fg_hwnd == own_hwnd {
        return false;
    }

    let mut cur = GetWindow(fg_hwnd, GW_HWNDNEXT);
    let mut steps = 0usize;
    while !cur.is_null() && steps < 256 {
        if cur == own_hwnd {
            return true;
        }
        cur = GetWindow(cur, GW_HWNDNEXT);
        steps += 1;
    }
    false
}

#[cfg(target_os = "windows")]
unsafe fn windows_enforce_toast_styles(raw: *mut std::ffi::c_void, interactive: bool) -> bool {
    const GWL_STYLE: i32 = -16;
    const GWL_EXSTYLE: i32 = -20;

    // 32-bit Win32 style masks (compared as u32 to avoid 64-bit sign-extension mismatches).
    const WS_POPUP: u32 = 0x8000_0000;
    const WS_CAPTION: u32 = 0x00C0_0000;
    const WS_THICKFRAME: u32 = 0x0004_0000;
    const WS_BORDER: u32 = 0x0080_0000;
    const WS_DLGFRAME: u32 = 0x0040_0000;
    const WS_SYSMENU: u32 = 0x0008_0000;
    const WS_MINIMIZEBOX: u32 = 0x0002_0000;
    const WS_MAXIMIZEBOX: u32 = 0x0001_0000;
    const FRAME_STYLE_BITS: u32 = WS_CAPTION
        | WS_THICKFRAME
        | WS_BORDER
        | WS_DLGFRAME
        | WS_SYSMENU
        | WS_MINIMIZEBOX
        | WS_MAXIMIZEBOX;

    const WS_EX_DLGMODALFRAME: u32 = 0x0000_0001;
    const WS_EX_TOOLWINDOW: u32 = 0x0000_0080;
    const WS_EX_WINDOWEDGE: u32 = 0x0000_0100;
    const WS_EX_CLIENTEDGE: u32 = 0x0000_0200;
    const WS_EX_STATICEDGE: u32 = 0x0002_0000;
    const WS_EX_APPWINDOW: u32 = 0x0004_0000;
    const WS_EX_NOACTIVATE: u32 = 0x0800_0000;
    const FRAME_EXSTYLE_BITS: u32 = WS_EX_DLGMODALFRAME
        | WS_EX_WINDOWEDGE
        | WS_EX_CLIENTEDGE
        | WS_EX_STATICEDGE
        | WS_EX_APPWINDOW;

    extern "system" {
        fn GetWindowLongPtrW(hwnd: *mut std::ffi::c_void, index: i32) -> isize;
        fn SetWindowLongPtrW(
            hwnd: *mut std::ffi::c_void,
            index: i32,
            new_long: isize,
        ) -> isize;
    }

    let mut frame_changed = false;

    let current_style = GetWindowLongPtrW(raw, GWL_STYLE) as u32;
    let desired_style = (current_style & !FRAME_STYLE_BITS) | WS_POPUP;
    if desired_style != current_style {
        SetWindowLongPtrW(raw, GWL_STYLE, desired_style as i32 as isize);
        frame_changed = true;
    }

    let current_exstyle = GetWindowLongPtrW(raw, GWL_EXSTYLE) as u32;
    let cleaned_exstyle = (current_exstyle & !FRAME_EXSTYLE_BITS) | WS_EX_TOOLWINDOW;
    let desired_exstyle = if interactive {
        cleaned_exstyle & !WS_EX_NOACTIVATE
    } else {
        cleaned_exstyle | WS_EX_NOACTIVATE
    };
    if desired_exstyle != current_exstyle {
        SetWindowLongPtrW(raw, GWL_EXSTYLE, desired_exstyle as i32 as isize);
        frame_changed = true;
    }

    frame_changed
}

#[cfg(target_os = "windows")]
unsafe fn windows_disable_toast_dwm_chrome(raw: *mut std::ffi::c_void) {
    const DWMWA_TRANSITIONS_FORCEDISABLED: u32 = 3;
    const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
    const DWMWA_BORDER_COLOR: u32 = 34;
    const DWMWCP_DONOTROUND: u32 = 1;
    const DWMWA_COLOR_NONE: u32 = 0xFFFF_FFFE;

    #[link(name = "dwmapi")]
    extern "system" {
        fn DwmSetWindowAttribute(
            hwnd: *mut std::ffi::c_void,
            dw_attribute: u32,
            pv_attribute: *const std::ffi::c_void,
            cb_attribute: u32,
        ) -> i32;
    }

    let disable_transitions: i32 = 1;
    let _ = DwmSetWindowAttribute(
        raw,
        DWMWA_TRANSITIONS_FORCEDISABLED,
        &disable_transitions as *const i32 as *const std::ffi::c_void,
        std::mem::size_of::<i32>() as u32,
    );

    let corner_pref: u32 = DWMWCP_DONOTROUND;
    let _ = DwmSetWindowAttribute(
        raw,
        DWMWA_WINDOW_CORNER_PREFERENCE,
        &corner_pref as *const u32 as *const std::ffi::c_void,
        std::mem::size_of::<u32>() as u32,
    );

    let border_color: u32 = DWMWA_COLOR_NONE;
    let _ = DwmSetWindowAttribute(
        raw,
        DWMWA_BORDER_COLOR,
        &border_color as *const u32 as *const std::ffi::c_void,
        std::mem::size_of::<u32>() as u32,
    );
}

fn sync_toast_interactive_style(app: &AppHandle, window: &WebviewWindow, interactive: bool, show: bool) {
    #[cfg(target_os = "windows")]
    let target_bounds = windows_get_foreground_fullscreen_bounds(app, window)
        .or_else(|| get_target_monitor(app).map(|monitor| get_toast_bounds(&monitor)));

    #[cfg(not(target_os = "windows"))]
    let target_bounds = get_target_monitor(app).map(|monitor| get_toast_bounds(&monitor));

    // On Windows, strip any non-client frame bits BEFORE measuring/setting outer geometry so
    // outer_size == inner_size and no classic ToolWindow titlebar or border can appear.
    #[cfg(target_os = "windows")]
    let (win_interactive_changed, mut win_frame_changed) = {
        let target_mode: u8 = if interactive { 2 } else { 1 };
        let prev_mode = app
            .state::<ToastState>()
            .win_interactive_mode
            .swap(target_mode, Ordering::SeqCst);
        let changed = prev_mode != target_mode;
        let frame_changed = if let Ok(hwnd) = window.hwnd() {
            let raw = hwnd.0 as *mut std::ffi::c_void;
            unsafe { windows_enforce_toast_styles(raw, interactive) }
        } else {
            false
        };
        (changed, frame_changed)
    };

    // Always sync position/size through Tauri/tao (only when changed) so WebView2
    // updates ICoreWebView2Controller::put_Bounds and repaints reliably across monitors.
    if let Some((position, size)) = target_bounds {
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

    #[cfg(not(target_os = "windows"))]
    let _ = window.set_skip_taskbar(true);

    #[cfg(target_os = "linux")]
    {
        use gtk::prelude::{GtkWindowExt, WidgetExt};

        fn apply_linux_toast_hints(
            window: &WebviewWindow,
            interactive: bool,
            use_override_redirect: bool,
        ) {
            if let Ok(gtk_win) = window.gtk_window() {
                gtk_win.set_skip_taskbar_hint(true);
                gtk_win.set_skip_pager_hint(true);
                gtk_win.set_keep_above(true);
                gtk_win.set_accept_focus(interactive);
                gtk_win.set_focus_on_map(interactive);
                gtk_win.set_can_focus(interactive);
                if !gtk_win.is_mapped() {
                    gtk_win.set_type_hint(if interactive {
                        gtk::gdk::WindowTypeHint::Normal
                    } else {
                        gtk::gdk::WindowTypeHint::Notification
                    });
                }
                if !gtk_win.is_realized() {
                    gtk_win.realize();
                }
                if let Some(gdk_win) = gtk_win.window() {
                    if !gtk_win.is_mapped() {
                        gdk_win.set_override_redirect(use_override_redirect);
                    }
                    gdk_win.set_accept_focus(interactive);
                    gdk_win.set_focus_on_map(interactive);
                }
            }
        }

        // On X11/XWayland, focused _NET_WM_STATE_FULLSCREEN windows sit above
        // _NET_WM_STATE_ABOVE and WindowTypeHint::Notification. Using override_redirect
        // for the click-through toast bypasses WM stacking and guarantees zero focus steal.
        let want_override_redirect = is_linux_x11() && !interactive;
        let state = app.state::<ToastState>();
        let prev_override_redirect = state.override_redirect.load(Ordering::SeqCst);
        let needs_remap = want_override_redirect != prev_override_redirect;

        let mut was_visible = window.is_visible().unwrap_or(false);
        if needs_remap {
            let _ = window.hide();
            was_visible = false;
        }

        let _ = window.set_focusable(interactive);
        let _ = window.set_ignore_cursor_events(!interactive);
        apply_linux_toast_hints(window, interactive, want_override_redirect);
        state
            .override_redirect
            .store(want_override_redirect, Ordering::SeqCst);
        if !want_override_redirect {
            let _ = window.set_always_on_top(true);
        }

        if show && !was_visible {
            let _ = window.show();
            // Re-apply geometry, hints, and input region after mapping (override_redirect
            // windows are not adjusted by the WM and must be explicitly positioned and raised).
            if let Some((position, size)) = target_bounds {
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
            apply_linux_toast_hints(window, interactive, want_override_redirect);
            if !want_override_redirect {
                let _ = window.set_always_on_top(true);
            }
            let _ = window.set_ignore_cursor_events(!interactive);
            let _ = window.set_focusable(interactive);
            if let Ok(gtk_win) = window.gtk_window() {
                if let Some(gdk_win) = gtk_win.window() {
                    gdk_win.raise();
                }
            }
            if interactive {
                let _ = window.set_focus();
            }
        } else if was_visible {
            if !want_override_redirect {
                let _ = window.set_always_on_top(true);
            }
            let _ = window.set_ignore_cursor_events(!interactive);
            let _ = window.set_focusable(interactive);
            if let Ok(gtk_win) = window.gtk_window() {
                if let Some(gdk_win) = gtk_win.window() {
                    gdk_win.raise();
                }
            }
            if interactive && show {
                let _ = window.set_focus();
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        // Let Tauri/tao manage click-through, focusability, and transparency mode only when
        // showing or changing mode so we avoid churning styles on every 750ms topmost tick.
        if show || win_interactive_changed {
            let _ = window.set_skip_taskbar(true);
            let _ = window.set_ignore_cursor_events(!interactive);
            let _ = window.set_focusable(interactive);
        }

        if let Ok(hwnd) = window.hwnd() {
            const HWND_TOPMOST: isize = -1;
            const HWND_NOTOPMOST: isize = -2;
            const SWP_NOSIZE: u32 = 0x0001;
            const SWP_NOMOVE: u32 = 0x0002;
            const SWP_NOACTIVATE: u32 = 0x0010;
            const SWP_FRAMECHANGED: u32 = 0x0020;
            const SWP_NOOWNERZORDER: u32 = 0x0200;

            extern "system" {
                fn GetForegroundWindow() -> *mut std::ffi::c_void;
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
                // Re-enforce WS_POPUP + frame-free styles after tao's set_focusable/set_ignore_cursor_events.
                if windows_enforce_toast_styles(raw, interactive) {
                    win_frame_changed = true;
                }
                if show || win_interactive_changed || win_frame_changed {
                    windows_disable_toast_dwm_chrome(raw);
                }

                // Call window.show() AFTER stripping non-client frame styles and setting
                // WS_EX_NOACTIVATE so focus stays in the game with zero frame flash.
                if show {
                    let _ = window.show();
                    if windows_enforce_toast_styles(raw, interactive) {
                        win_frame_changed = true;
                    }
                    windows_disable_toast_dwm_chrome(raw);
                }

                let fg = GetForegroundWindow();
                let fg_above = windows_is_fg_above(raw, fg);

                if show || win_interactive_changed || fg_above {
                    let _ = window.set_always_on_top(true);
                }

                let mut flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER;
                if win_frame_changed {
                    flags |= SWP_FRAMECHANGED;
                }

                // Only cycle HWND_NOTOPMOST -> HWND_TOPMOST when a foreground window is genuinely
                // above our toast in Z-order; doing it unconditionally on every show can drop the
                // overlay behind fullscreen DirectX/OpenGL/Vulkan games.
                if fg_above {
                    SetWindowPos(
                        raw,
                        HWND_NOTOPMOST as *mut std::ffi::c_void,
                        0,
                        0,
                        0,
                        0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER,
                    );
                }

                SetWindowPos(
                    raw,
                    HWND_TOPMOST as *mut std::ffi::c_void,
                    0,
                    0,
                    0,
                    0,
                    flags,
                );

                if show && interactive {
                    let _ = window.set_focus();
                }
            }
        } else {
            let _ = window.set_always_on_top(true);
            if show {
                let _ = window.show();
                if interactive {
                    let _ = window.set_focus();
                }
            }
        }
    }

    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        let _ = window.set_always_on_top(true);
        let _ = window.set_ignore_cursor_events(!interactive);
        let _ = window.set_focusable(interactive);

        if show {
            let _ = window.show();
            if interactive {
                let _ = window.set_focus();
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
        let (position, size) = get_toast_bounds(&monitor);
        builder = builder
            .inner_size(size.width as f64 / scale, size.height as f64 / scale)
            .position(position.x as f64 / scale, position.y as f64 / scale);
    } else {
        builder = builder.inner_size(1920.0, 1080.0);
    }

    let window = builder.build().map_err(|e| e.to_string())?;
    let app_for_main = app.clone();
    let win_for_main = window.clone();
    let _ = app.run_on_main_thread(move || {
        sync_toast_geometry_and_topmost(&app_for_main, &win_for_main, false);
    });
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

    let app_for_main = app.clone();
    let win_for_main = window.clone();
    app.run_on_main_thread(move || {
        sync_toast_geometry_and_topmost(&app_for_main, &win_for_main, true);
    })
    .map_err(|e| e.to_string())?;
    window
        .emit("overlay-toast", payload)
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn keep_overlay_toast_on_top(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("alert-toast") {
        let app_for_main = app.clone();
        app.run_on_main_thread(move || {
            if window.is_visible().unwrap_or(false) {
                sync_toast_geometry_and_topmost(&app_for_main, &window, false);
            }
        })
        .map_err(|e| e.to_string())?;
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
    {
        let state = app.state::<ToastState>();
        if state.repositioning.load(Ordering::SeqCst) {
            return Ok(());
        }
        if let Some(gen) = expected_generation {
            if state.generation.load(Ordering::SeqCst) != gen {
                return Ok(());
            }
        }
    }
    if let Some(window) = app.get_webview_window("alert-toast") {
        let app_for_main = app.clone();
        app.run_on_main_thread(move || {
            let state = app_for_main.state::<ToastState>();
            if state.repositioning.load(Ordering::SeqCst) {
                return;
            }
            if let Some(gen) = expected_generation {
                if state.generation.load(Ordering::SeqCst) != gen {
                    return;
                }
            }
            let _ = window.hide();
        })
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn get_toast_generation(app: AppHandle) -> u64 {
    app.state::<ToastState>().generation.load(Ordering::SeqCst)
}

#[tauri::command]
async fn clear_overlay_toast(app: AppHandle) -> Result<(), String> {
    {
        let state = app.state::<ToastState>();
        state.generation.fetch_add(1, Ordering::SeqCst);
        if let Ok(mut pending) = state.pending.lock() {
            *pending = None;
        };
    }
    if let Some(window) = app.get_webview_window("alert-toast") {
        let _ = window.emit("overlay-toast-clear", ());
        let app_for_main = app.clone();
        app.run_on_main_thread(move || {
            if !app_for_main.state::<ToastState>().repositioning.load(Ordering::SeqCst) {
                let _ = window.hide();
            }
        })
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn get_obs_overlay_url(app: AppHandle) -> Result<String, String> {
    app.try_state::<ObsOverlayState>()
        .map(|s| s.url())
        .ok_or_else(|| "OBS overlay server is not running".to_string())
}

#[tauri::command]
fn publish_obs_alert(app: AppHandle, alert: serde_json::Value) {
    if let Some(state) = app.try_state::<ObsOverlayState>() {
        state.publish_alert(alert);
    }
}

#[tauri::command]
fn update_obs_config(
    app: AppHandle,
    config: serde_json::Value,
    language: String,
    app_theme: String,
) {
    if let Some(state) = app.try_state::<ObsOverlayState>() {
        state.update_config(config, language, app_theme);
    }
}

#[tauri::command]
fn clear_obs_alerts(app: AppHandle) {
    if let Some(state) = app.try_state::<ObsOverlayState>() {
        state.clear_alerts();
    }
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

    let app_for_main = app.clone();
    let win_for_main = window.clone();
    app.run_on_main_thread(move || {
        sync_toast_interactive_style(&app_for_main, &win_for_main, true, true);
    })
    .map_err(|e| e.to_string())?;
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
        let app_for_main = app.clone();
        app.run_on_main_thread(move || {
            sync_toast_interactive_style(&app_for_main, &window, false, has_active_alerts);
            if !has_active_alerts {
                let _ = window.hide();
            }
        })
        .map_err(|e| e.to_string())?;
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

const KICK_USER_AGENT: &str =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

fn curl_binary() -> &'static str {
    if cfg!(target_os = "windows") {
        "curl.exe"
    } else {
        "curl"
    }
}

fn run_curl_hidden(args: &[String]) -> Result<String, String> {
    let mut cmd = Command::new(curl_binary());
    cmd.args(args);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let output = cmd.output().map_err(|e| format!("curl unavailable: {e}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("curl failed ({}): {}", output.status, stderr.trim()));
    }
    let body = String::from_utf8_lossy(&output.stdout).to_string();
    if body.trim().is_empty() {
        return Err("Empty response from Kick".to_string());
    }
    Ok(body)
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

    if let Ok(client) = reqwest::Client::builder()
        .user_agent(KICK_USER_AGENT)
        .timeout(Duration::from_secs(10))
        .build()
    {
        if let Ok(response) = client
            .get(&url)
            .header("Accept", "application/json")
            .header("Accept-Language", "en-US,en;q=0.9")
            .header("Referer", &referer)
            .send()
            .await
        {
            if response.status().is_success() {
                if let Ok(text) = response.text().await {
                    if text.contains("\"chatroom\"") {
                        return Ok(text);
                    }
                }
            }
        }
    }

    // Fallback to system curl (passes Cloudflare TLS fingerprint check on Kick API v2)
    let curl_args = vec![
        "-sS".to_string(),
        "-L".to_string(),
        "--fail".to_string(),
        "--max-time".to_string(),
        "10".to_string(),
        "-H".to_string(),
        "Accept: application/json".to_string(),
        "-H".to_string(),
        "Accept-Language: en-US,en;q=0.9".to_string(),
        "-H".to_string(),
        format!("User-Agent: {}", KICK_USER_AGENT),
        "-H".to_string(),
        format!("Referer: {}", referer),
        url,
    ];
    let body = tauri::async_runtime::spawn_blocking(move || run_curl_hidden(&curl_args))
        .await
        .map_err(|e| e.to_string())??;
    if !body.contains("\"chatroom\"") {
        return Err("HTTP 403: Kick blocked channel lookup".to_string());
    }
    Ok(body)
}

fn fetch_kick_realtime_token_sync(client_id: &str) -> Result<String, String> {
    let payload = serde_json::json!({ "client_id": client_id }).to_string();
    let auth_url = "https://web.kick.com/api/v1/realtime/auth/connection";

    let raw = tauri::async_runtime::block_on(async {
        let client = reqwest::Client::builder()
            .user_agent(KICK_USER_AGENT)
            .timeout(Duration::from_secs(10))
            .build()
            .map_err(|e| e.to_string())?;
        let response = client
            .post(auth_url)
            .header("Accept", "application/json")
            .header("Content-Type", "application/json")
            .header("Origin", "https://kick.com")
            .header("Referer", "https://kick.com/")
            .body(payload.clone())
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if !response.status().is_success() {
            return Err(format!("Kick auth HTTP {}", response.status()));
        }
        response.text().await.map_err(|e| e.to_string())
    });

    let body = match raw {
        Ok(text) => text,
        Err(_) => {
            let curl_args = vec![
                "-sS".to_string(),
                "--fail".to_string(),
                "--max-time".to_string(),
                "10".to_string(),
                "-X".to_string(),
                "POST".to_string(),
                "-H".to_string(),
                "Accept: application/json".to_string(),
                "-H".to_string(),
                "Content-Type: application/json".to_string(),
                "-H".to_string(),
                "Origin: https://kick.com".to_string(),
                "-H".to_string(),
                format!("User-Agent: {}", KICK_USER_AGENT),
                "-d".to_string(),
                payload,
                auth_url.to_string(),
            ];
            run_curl_hidden(&curl_args)?
        }
    };

    let parsed: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
    let token = parsed
        .get("data")
        .and_then(|d| d.get("token"))
        .and_then(|t| t.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| s.len() > 20)
        .ok_or_else(|| "Kick auth response missing token".to_string())?;
    Ok(token)
}

fn emit_kick_status(app: &AppHandle, status: KickStreamStatusEvent) {
    let _ = app.emit("notifychat://kick-status", status);
}

fn set_ws_read_timeout(
    socket: &tungstenite::WebSocket<tungstenite::stream::MaybeTlsStream<std::net::TcpStream>>,
    timeout: Duration,
) {
    use tungstenite::stream::MaybeTlsStream;
    match socket.get_ref() {
        MaybeTlsStream::Plain(stream) => {
            let _ = stream.set_read_timeout(Some(timeout));
        }
        MaybeTlsStream::Rustls(stream) => {
            let _ = stream.get_ref().set_read_timeout(Some(timeout));
        }
        _ => {}
    }
}

fn stop_kick_stream_inner(state: &KickStreamState) {
    if let Ok(mut guard) = state.stop_flag.lock() {
        if let Some(flag) = guard.take() {
            flag.store(true, Ordering::SeqCst);
        }
    }
}

#[tauri::command]
fn kick_stop_stream(state: tauri::State<'_, KickStreamState>) {
    stop_kick_stream_inner(&state);
}

#[tauri::command]
fn kick_start_stream(
    app: AppHandle,
    state: tauri::State<'_, KickStreamState>,
    chatroom_id: String,
    channel_label: String,
    input: String,
    client_id: String,
) -> Result<(), String> {
    let room = chatroom_id.trim().to_string();
    if room.is_empty() || room.len() > 16 || !room.chars().all(|c| c.is_ascii_digit()) {
        return Err("Invalid Kick chatroom ID".to_string());
    }
    let cid = client_id.trim().to_string();
    if cid.len() < 8
        || cid.len() > 64
        || !cid
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-')
    {
        return Err("Invalid Kick client ID".to_string());
    }

    stop_kick_stream_inner(&state);
    let stop = Arc::new(AtomicBool::new(false));
    if let Ok(mut guard) = state.stop_flag.lock() {
        *guard = Some(stop.clone());
    }

    std::thread::spawn(move || {
        use tungstenite::client::IntoClientRequest;
        use tungstenite::Message;

        let endpoints = [
            "wss://realtime.us-east-1.platform.kick.com/connection/websocket",
            "wss://realtime.us-west-2.platform.kick.com/connection/websocket",
        ];
        let mut endpoint_idx = 0usize;
        let mut consecutive_failures = 0u32;
        let target_channel = format!("chatrooms.{}.v2", room);

        while !stop.load(Ordering::SeqCst) {
            let token = match fetch_kick_realtime_token_sync(&cid) {
                Ok(t) => t,
                Err(err) => {
                    if stop.load(Ordering::SeqCst) {
                        break;
                    }
                    consecutive_failures += 1;
                    emit_kick_status(
                        &app,
                        KickStreamStatusEvent {
                            state: "error",
                            input: input.clone(),
                            channel: channel_label.clone(),
                            chatroom_id: room.clone(),
                            error: Some(err),
                        },
                    );
                    if consecutive_failures >= 5 || stop.load(Ordering::SeqCst) {
                        break;
                    }
                    std::thread::sleep(Duration::from_secs(4));
                    continue;
                }
            };

            if stop.load(Ordering::SeqCst) {
                break;
            }

            let ws_url = endpoints[endpoint_idx % endpoints.len()];
            endpoint_idx = endpoint_idx.wrapping_add(1);

            let mut request = match ws_url.into_client_request() {
                Ok(r) => r,
                Err(e) => {
                    emit_kick_status(
                        &app,
                        KickStreamStatusEvent {
                            state: "error",
                            input: input.clone(),
                            channel: channel_label.clone(),
                            chatroom_id: room.clone(),
                            error: Some(e.to_string()),
                        },
                    );
                    break;
                }
            };
            request.headers_mut().insert(
                "Origin",
                tungstenite::http::HeaderValue::from_static("https://kick.com"),
            );

            let mut socket = match tungstenite::connect(request) {
                Ok((s, _)) => s,
                Err(err) => {
                    if stop.load(Ordering::SeqCst) {
                        break;
                    }
                    consecutive_failures += 1;
                    emit_kick_status(
                        &app,
                        KickStreamStatusEvent {
                            state: "error",
                            input: input.clone(),
                            channel: channel_label.clone(),
                            chatroom_id: room.clone(),
                            error: Some(format!("Kick WS error: {err}")),
                        },
                    );
                    if consecutive_failures >= 5 {
                        break;
                    }
                    std::thread::sleep(Duration::from_secs(4));
                    continue;
                }
            };

            set_ws_read_timeout(&socket, Duration::from_millis(800));
            let connect_cmd = serde_json::json!({
                "id": 1,
                "connect": { "token": token, "name": "js" }
            })
            .to_string();
            if let Err(err) = socket.send(Message::text(connect_cmd)) {
                if stop.load(Ordering::SeqCst) {
                    break;
                }
                consecutive_failures += 1;
                emit_kick_status(
                    &app,
                    KickStreamStatusEvent {
                        state: "error",
                        input: input.clone(),
                        channel: channel_label.clone(),
                        chatroom_id: room.clone(),
                        error: Some(format!("Kick handshake failed: {err}")),
                    },
                );
                if consecutive_failures >= 5 {
                    break;
                }
                std::thread::sleep(Duration::from_secs(4));
                continue;
            }

            let mut next_cmd_id = 3u64;
            let mut next_refresh_at = Instant::now() + Duration::from_secs(2400);
            let mut is_connected = false;

            while !stop.load(Ordering::SeqCst) {
                if is_connected && Instant::now() >= next_refresh_at {
                    if let Ok(new_token) = fetch_kick_realtime_token_sync(&cid) {
                        let refresh_cmd = serde_json::json!({
                            "id": next_cmd_id,
                            "refresh": { "token": new_token }
                        })
                        .to_string();
                        next_cmd_id += 1;
                        let _ = socket.send(Message::text(refresh_cmd));
                        next_refresh_at = Instant::now() + Duration::from_secs(2400);
                    } else {
                        next_refresh_at = Instant::now() + Duration::from_secs(60);
                    }
                }

                match socket.read() {
                    Ok(Message::Text(text)) => {
                        let raw_text = text.to_string();
                        for line in raw_text.split('\n') {
                            let trimmed = line.trim();
                            if trimmed.is_empty() {
                                continue;
                            }
                            if trimmed == "{}" {
                                let _ = socket.send(Message::text("{}"));
                                continue;
                            }
                            if let Ok(val) = serde_json::from_str::<serde_json::Value>(trimmed) {
                                if val.get("id").and_then(|v| v.as_u64()) == Some(1)
                                    && val.get("connect").is_some()
                                {
                                    if let Some(ttl) = val
                                        .get("connect")
                                        .and_then(|c| c.get("ttl"))
                                        .and_then(|t| t.as_u64())
                                    {
                                        if ttl > 180 {
                                            next_refresh_at =
                                                Instant::now() + Duration::from_secs(ttl - 120);
                                        }
                                    }
                                    let sub_cmd = serde_json::json!({
                                        "id": 2,
                                        "subscribe": { "channel": target_channel }
                                    })
                                    .to_string();
                                    let _ = socket.send(Message::text(sub_cmd));
                                    continue;
                                }
                                if val.get("id").and_then(|v| v.as_u64()) == Some(2)
                                    && val.get("subscribe").is_some()
                                {
                                    is_connected = true;
                                    consecutive_failures = 0;
                                    emit_kick_status(
                                        &app,
                                        KickStreamStatusEvent {
                                            state: "connected",
                                            input: input.clone(),
                                            channel: channel_label.clone(),
                                            chatroom_id: room.clone(),
                                            error: None,
                                        },
                                    );
                                    continue;
                                }
                                if val.get("push").is_some() {
                                    let _ = app.emit("notifychat://kick-frame", trimmed.to_string());
                                    continue;
                                }
                                if let Some(err_obj) = val.get("error") {
                                    let code = err_obj.get("code").and_then(|c| c.as_i64()).unwrap_or(0);
                                    if code != 105 {
                                        let msg = err_obj
                                            .get("message")
                                            .and_then(|m| m.as_str())
                                            .unwrap_or("Kick realtime error")
                                            .to_string();
                                        emit_kick_status(
                                            &app,
                                            KickStreamStatusEvent {
                                                state: "error",
                                                input: input.clone(),
                                                channel: channel_label.clone(),
                                                chatroom_id: room.clone(),
                                                error: Some(msg),
                                            },
                                        );
                                    }
                                }
                            }
                        }
                    }
                    Ok(Message::Ping(payload)) => {
                        let _ = socket.send(Message::Pong(payload));
                    }
                    Ok(Message::Close(_)) => break,
                    Ok(_) => {}
                    Err(tungstenite::Error::Io(ref e))
                        if matches!(
                            e.kind(),
                            std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                        ) =>
                    {
                        continue;
                    }
                    Err(_) => break,
                }
            }

            let _ = socket.close(None);
            if stop.load(Ordering::SeqCst) {
                break;
            }
            if is_connected {
                emit_kick_status(
                    &app,
                    KickStreamStatusEvent {
                        state: "connecting",
                        input: input.clone(),
                        channel: channel_label.clone(),
                        chatroom_id: room.clone(),
                        error: None,
                    },
                );
            }
            std::thread::sleep(Duration::from_secs(3));
        }
    });

    Ok(())
}

#[cfg(target_os = "windows")]
const AUTOSTART_REG_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
#[cfg(target_os = "windows")]
const AUTOSTART_REG_VALUE: &str = "NotifyChat";

#[cfg(target_os = "linux")]
fn linux_autostart_path() -> Option<std::path::PathBuf> {
    let base = std::env::var_os("XDG_CONFIG_HOME")
        .map(std::path::PathBuf::from)
        .or_else(|| {
            std::env::var_os("HOME").map(|h| std::path::PathBuf::from(h).join(".config"))
        })?;
    Some(base.join("autostart").join("notifychat.desktop"))
}

#[tauri::command]
fn get_autostart_enabled() -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        let output = Command::new("reg.exe")
            .args(["query", AUTOSTART_REG_KEY, "/v", AUTOSTART_REG_VALUE])
            .creation_flags(0x08000000)
            .output()
            .map_err(|e| e.to_string())?;
        return Ok(output.status.success());
    }

    #[cfg(target_os = "linux")]
    {
        if let Some(path) = linux_autostart_path() {
            return Ok(path.exists());
        }
        return Ok(false);
    }

    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        Ok(false)
    }
}

#[tauri::command]
fn set_autostart_enabled(enabled: bool) -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        if enabled {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            let value = format!("\"{}\"", exe.display());
            let output = Command::new("reg.exe")
                .args([
                    "add",
                    AUTOSTART_REG_KEY,
                    "/v",
                    AUTOSTART_REG_VALUE,
                    "/t",
                    "REG_SZ",
                    "/d",
                    &value,
                    "/f",
                ])
                .creation_flags(0x08000000)
                .output()
                .map_err(|e| e.to_string())?;
            if !output.status.success() {
                let stderr = String::from_utf8_lossy(&output.stderr);
                return Err(format!("Failed to enable autostart: {}", stderr.trim()));
            }
            return Ok(true);
        } else {
            let output = Command::new("reg.exe")
                .args(["delete", AUTOSTART_REG_KEY, "/v", AUTOSTART_REG_VALUE, "/f"])
                .creation_flags(0x08000000)
                .output()
                .map_err(|e| e.to_string())?;
            // Ignore exit code if the value does not exist
            let _ = output;
            return Ok(false);
        }
    }

    #[cfg(target_os = "linux")]
    {
        let path = linux_autostart_path()
            .ok_or_else(|| "Could not determine autostart directory".to_string())?;
        if enabled {
            if let Some(parent) = path.parent() {
                std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let exec_path = std::env::var_os("APPIMAGE")
                .map(std::path::PathBuf::from)
                .or_else(|| std::env::current_exe().ok())
                .ok_or_else(|| "Could not resolve executable path".to_string())?;
            let escaped_exec = exec_path
                .to_string_lossy()
                .replace('\\', "\\\\")
                .replace('"', "\\\"")
                .replace('$', "\\$")
                .replace('`', "\\`");
            let desktop_entry = format!(
                "[Desktop Entry]\nType=Application\nName=NotifyChat\nComment=Private live chat alert monitor\nExec=\"{}\"\nTerminal=false\nX-GNOME-Autostart-enabled=true\n",
                escaped_exec
            );
            std::fs::write(&path, desktop_entry).map_err(|e| e.to_string())?;
            return Ok(true);
        } else {
            if path.exists() {
                std::fs::remove_file(&path).map_err(|e| e.to_string())?;
            }
            return Ok(false);
        }
    }

    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        let _ = enabled;
        Err("Autostart is only supported on Windows and Linux".to_string())
    }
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

fn prepare_app_for_update_exit(app: &AppHandle) {
    stop_kick_stream_inner(&app.state::<KickStreamState>());
    if let Some(toast) = app.get_webview_window("alert-toast") {
        let _ = toast.close();
    }
    if let Some(hud) = app.get_webview_window("alert-hud") {
        let _ = hud.close();
    }
    app.state::<TrayState>()
        .is_quitting
        .store(true, Ordering::SeqCst);
    app.exit(0);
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
        const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let current_pid = std::process::id().to_string();
        let ps_script = concat!(
            "$pidToWait = [int]$env:NOTIFYCHAT_PID; ",
            "try { Wait-Process -Id $pidToWait -Timeout 12 -ErrorAction SilentlyContinue } catch {}; ",
            "if (Get-Process -Id $pidToWait -ErrorAction SilentlyContinue) { ",
            "  Stop-Process -Id $pidToWait -Force -ErrorAction SilentlyContinue; ",
            "  Start-Sleep -Milliseconds 800 ",
            "}; ",
            "Start-Sleep -Milliseconds 700; ",
            "$exitCode = 1; ",
            "for ($attempt = 0; $attempt -lt 2; $attempt++) { ",
            "  try { ",
            "    $proc = Start-Process -FilePath $env:NOTIFYCHAT_INSTALLER -ArgumentList '/P' -Wait -PassThru; ",
            "    if ($null -ne $proc) { $exitCode = $proc.ExitCode } ",
            "  } catch { $exitCode = 1 }; ",
            "  if ($exitCode -eq 0) { break }; ",
            "  Start-Sleep -Milliseconds 1500 ",
            "}; ",
            "Remove-Item -Force -ErrorAction SilentlyContinue $env:NOTIFYCHAT_INSTALLER; ",
            "if (Test-Path $env:NOTIFYCHAT_EXE) { ",
            "  Start-Process -FilePath $env:NOTIFYCHAT_EXE ",
            "}"
        );

        Command::new("powershell")
            .args([
                "-NoProfile",
                "-ExecutionPolicy",
                "Bypass",
                "-WindowStyle",
                "Hidden",
                "-Command",
                ps_script,
            ])
            .env("NOTIFYCHAT_INSTALLER", &temp_path)
            .env("NOTIFYCHAT_EXE", &current_exe)
            .env("NOTIFYCHAT_PID", &current_pid)
            .creation_flags(CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| e.to_string())?;

        prepare_app_for_update_exit(&app);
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

            prepare_app_for_update_exit(&app);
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

            prepare_app_for_update_exit(&app);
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

            prepare_app_for_update_exit(&app);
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
    let _ = rustls::crypto::ring::default_provider().install_default();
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
            #[cfg(target_os = "linux")]
            override_redirect: AtomicBool::new(false),
            #[cfg(target_os = "windows")]
            win_interactive_mode: std::sync::atomic::AtomicU8::new(0),
            generation: std::sync::atomic::AtomicU64::new(0),
        })
        .manage(KickStreamState {
            stop_flag: Mutex::new(None),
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
                        stop_kick_stream_inner(&app.state::<KickStreamState>());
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
            match ObsOverlayState::start() {
                Ok(obs_state) => {
                    app.manage(obs_state);
                }
                Err(err) => {
                    eprintln!("Failed to start OBS overlay server: {err}");
                }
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
            clear_overlay_toast,
            get_obs_overlay_url,
            publish_obs_alert,
            update_obs_config,
            clear_obs_alerts,
            start_overlay_reposition,
            take_pending_reposition,
            finish_overlay_reposition,
            set_tray_language,
            youtube_fetch_page,
            youtube_fetch_live_chat,
            kick_fetch_channel,
            kick_start_stream,
            kick_stop_stream,
            get_autostart_enabled,
            set_autostart_enabled,
            get_update_platform_info,
            fetch_latest_release,
            install_release_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running NotifyChat desktop application");
}
