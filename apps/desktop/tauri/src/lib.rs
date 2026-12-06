mod auth;
mod database;
mod documents;
mod engine;
mod error;
mod files;
mod notifications;
mod spotlight;
mod store;
mod tray;

use std::error::Error;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    register_plugins(tauri::Builder::default())
        .manage(auth::AuthState::default())
        .manage(engine::EngineState::default())
        .manage(documents::WorkspaceFolders::default())
        .manage(files::DropLimit::default())
        .manage(files::watch::WatchState::default())
        .invoke_handler(command_handler())
        .setup(setup)
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

/// Runs blocking work (filesystem reads and writes) on the blocking thread pool,
/// so it never holds up the main thread or an async worker.
pub(crate) async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> error::Result<T> + Send + 'static,
) -> error::Result<T> {
    tauri::async_runtime::spawn_blocking(work).await?
}

/// The commands the web layer invokes, grouped by domain (each lives in its
/// domain's `mod.rs`).
fn command_handler<R: tauri::Runtime>() -> impl Fn(tauri::ipc::Invoke<R>) -> bool {
    tauri::generate_handler![
        auth::auth_token,
        auth::clear_auth_token,
        auth::set_authed,
        database::store_list,
        database::store_get,
        database::store_upsert,
        database::store_delete,
        documents::pick_workspace_folder,
        documents::bind_workspace_folder,
        documents::unbind_workspace_folder,
        documents::documents_read,
        documents::documents_write,
        documents::documents_remove,
        documents::documents_scan,
        engine::detect,
        engine::redact,
        files::open_files,
        files::save_file,
        files::set_drop_limit,
        files::set_watch_folder,
        files::scan_watch_folder,
        files::watch_folder,
        files::clear_watch_folder,
        notifications::notify,
        notifications::notifications_enabled,
        notifications::set_notifications_enabled,
        notifications::notification_prefs,
        notifications::set_notification_prefs,
        spotlight::toggle_spotlight,
        spotlight::hide_spotlight,
        spotlight::open_main_window,
        tray::set_tray_labels,
        tray::set_badge_count,
    ]
}

/// Register every Tauri plugin, in the required order.
fn register_plugins(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    // Single-instance MUST be the first plugin (Windows/Linux). A `nvisy://` deep
    // link starts a second process there; this forwards its argv to the running
    // instance, whose handler pulls the callback URL out and completes sign-in —
    // otherwise the token would land in the throwaway process. macOS delivers the
    // URL in-process via `on_open_url`, so it needs neither this plugin nor argv.
    #[cfg(any(target_os = "windows", target_os = "linux"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
        let urls: Vec<url::Url> = argv
            .iter()
            .filter_map(|arg| url::Url::parse(arg).ok())
            .filter(|url| url.scheme() == auth::CALLBACK_SCHEME)
            .collect();
        if !urls.is_empty() {
            auth::handle_deep_links(app, &urls);
        }
    }));

    builder
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_http::init())
        // Drives the native Finder open/save panels; the file commands read and
        // write the chosen paths in Rust so the webview never needs fs scope.
        .plugin(tauri_plugin_dialog::init())
        // Native completion notifications for long detection jobs.
        .plugin(tauri_plugin_notification::init())
        // Auth: open the system browser for sign-in (opener) and receive the
        // token back via the `nvisy://auth/callback` deep link.
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(spotlight::shortcut_plugin())
}

/// One-time app setup once the builder has run: install logging (debug), create
/// the tray, wire window events, and arm the launcher shortcut and auth deep
/// link.
fn setup(app: &mut tauri::App) -> Result<(), Box<dyn Error>> {
    if cfg!(debug_assertions) {
        app.handle().plugin(
            tauri_plugin_log::Builder::default()
                .level(log::LevelFilter::Info)
                .build(),
        )?;
    }

    // Open the on-device entity store and manage it, so the local repository's
    // commands can reach it. Opening touches the filesystem and applies the
    // schema, so it runs on the async runtime before the app serves any command.
    let database = tauri::async_runtime::block_on(database::open(app.handle()))?;
    app.manage(database);

    // Seed the workspace→folder bindings from the ones persisted in past sessions
    // (written only by Rust, on a bind of a user-picked folder). Loading Rust's
    // own file is trusted, so past workspaces are authorized without a re-pick,
    // while the webview still can't introduce or repoint a binding.
    app.state::<documents::WorkspaceFolders>()
        .load(app.handle());

    // The tray is the app's anchor: it summons the main window and holds the
    // spotlight launcher, the notifications toggle, and quit.
    tray::create(app.handle())?;

    wire_window_events(app);

    // Arm the launcher (global hotkey) and capture the auth callback deep link.
    // The watched folder stays disarmed until the frontend's `scan_watch_folder`
    // supplies its accepted extensions.
    spotlight::register_shortcut(app.handle());
    auth::register_deep_link(app.handle());

    Ok(())
}

/// Wire per-window event handlers: the main window hides (tray-first) and reads
/// OS file drops; the spotlight launcher dismisses on blur. Both windows only
/// hide, never close, so they can be re-summoned.
fn wire_window_events<R: tauri::Runtime>(app: &tauri::App<R>) {
    if let Some(window) = app.get_webview_window(tray::MAIN_WINDOW) {
        let handle = window.clone();
        window.on_window_event(move |event| {
            tray::on_window_event(&handle, event);
            files::on_window_event(&handle, event);
        });
    }

    if let Some(window) = app.get_webview_window(spotlight::SPOTLIGHT_WINDOW) {
        let handle = window.clone();
        window.on_window_event(move |event| spotlight::on_window_event(&handle, event));
    }
}
