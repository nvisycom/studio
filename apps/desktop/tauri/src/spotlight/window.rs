//! The spotlight launcher window.
//!
//! A small, borderless, always-on-top window — think Spotlight / Raycast — that
//! drops in from a global hotkey or the tray to let the user start something
//! (message the assistant, attach a file) without opening the full app. It is
//! declared hidden in `tauri.conf.json` and revealed on demand; like the main
//! window it is only ever hidden, never destroyed, so it can be re-summoned
//! instantly.
//!
//! It dismisses itself the moment it loses focus (again, like Spotlight), so the
//! launcher never lingers behind other windows.

use tauri::{AppHandle, Manager, Runtime, WindowEvent};

use crate::{auth, tray};

/// Label of the spotlight window (matches `tauri.conf.json`).
pub const SPOTLIGHT_WINDOW: &str = "spotlight";

/// The default global shortcut that toggles the launcher. Users can't rebind it
/// yet; kept here so the registration and the tray label stay in sync.
pub const TOGGLE_SHORTCUT: &str = "CmdOrCtrl+Shift+K";

/// Fraction of the screen height the launcher's top edge sits at — placing it in
/// the lower third (like a command bar rising from the bottom) rather than dead
/// center.
const VERTICAL_ANCHOR: f64 = 0.72;

/// Show, focus, and raise the launcher. Recreates nothing — the window is only
/// hidden, never destroyed, so it always exists to reveal. Positioned centered
/// horizontally and low on the current monitor before showing.
///
/// Signed out, the launcher is useless — everything it does needs auth — so we
/// summon the main window (which shows login) instead of a dead overlay.
pub fn show<R: Runtime>(app: &AppHandle<R>) {
    if !auth::is_authed(app) {
        tray::show_main_window(app);
        return;
    }
    if let Some(window) = app.get_webview_window(SPOTLIGHT_WINDOW) {
        position(&window);
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Center the launcher horizontally and anchor it low on the monitor it's on.
/// Falls back to Tauri's centering if monitor/size info is unavailable.
fn position<R: Runtime>(window: &tauri::WebviewWindow<R>) {
    use tauri::Position;

    let placed = anchored_position(window)
        .and_then(|position| window.set_position(Position::Physical(position)).ok());
    if placed.is_none() {
        let _ = window.center();
    }
}

/// Where the launcher goes on its current monitor: centered horizontally, its
/// top edge at [`VERTICAL_ANCHOR`] of the screen height. Offset by the monitor's
/// own origin so multi-monitor setups place it on the active screen, not the
/// primary. `None` when the monitor or window size can't be read.
fn anchored_position<R: Runtime>(
    window: &tauri::WebviewWindow<R>,
) -> Option<tauri::PhysicalPosition<i32>> {
    let monitor = window.current_monitor().ok().flatten()?;
    let screen = monitor.size();
    let win = window.outer_size().ok()?;
    let origin = monitor.position();

    let x_offset = i32::try_from(screen.width.saturating_sub(win.width) / 2).ok()?;
    // Pixel coordinates: rounding a fraction of the screen height to whole
    // pixels is the intent, and a screen is far smaller than `i32::MAX`.
    #[allow(clippy::cast_possible_truncation)]
    let y_offset = (f64::from(screen.height) * VERTICAL_ANCHOR).round() as i32;
    Some(tauri::PhysicalPosition {
        x: origin.x + x_offset,
        y: origin.y + y_offset,
    })
}

/// Hide the launcher back out of sight.
pub fn hide<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window(SPOTLIGHT_WINDOW) {
        let _ = window.hide();
    }
}

/// Toggle the launcher's visibility — the action bound to the global hotkey and
/// the tray item. Summons it when hidden, dismisses it when already up.
pub fn toggle<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window(SPOTLIGHT_WINDOW) {
        if window.is_visible().unwrap_or(false) {
            hide(app);
        } else {
            show(app);
        }
    }
}

/// Dismiss the launcher when it loses focus, so it behaves like a spotlight
/// overlay rather than a lingering window. Wire this as the window's event
/// handler during setup.
pub fn on_window_event<R: Runtime>(window: &tauri::WebviewWindow<R>, event: &WindowEvent) {
    match event {
        // Focus lost — the user clicked away, so get out of the way.
        WindowEvent::Focused(false) => hide(window.app_handle()),
        // Closing (e.g. Esc-to-close from the frontend) hides rather than
        // destroys, mirroring the main window, so it can be summoned again.
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            let _ = window.hide();
        }
        _ => {}
    }
}

/// The global-shortcut plugin, with a handler that toggles the launcher when the
/// spotlight hotkey fires. Firing on key-press only (not release) keeps a single
/// tap from toggling twice. The target shortcut is parsed once and compared by
/// value (`Shortcut: PartialEq`).
pub fn shortcut_plugin<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
    use tauri_plugin_global_shortcut::{Shortcut, ShortcutState};

    let hotkey: Option<Shortcut> = TOGGLE_SHORTCUT.parse().ok();

    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(move |app, shortcut, event| {
            if event.state() == ShortcutState::Pressed && hotkey.as_ref() == Some(shortcut) {
                toggle(app);
            }
        })
        .build()
}

/// Bind the spotlight toggle shortcut once the plugin is initialized. A failure
/// here (e.g. the combo is already claimed by another app) is logged and
/// swallowed — the tray item still opens the launcher, so the app stays usable.
pub fn register_shortcut<R: Runtime>(app: &AppHandle<R>) {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;

    if let Err(error) = app.global_shortcut().register(TOGGLE_SHORTCUT) {
        log::warn!("failed to register spotlight shortcut: {error}");
    }
}
