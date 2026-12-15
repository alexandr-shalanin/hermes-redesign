use std::path::PathBuf;
use std::sync::Mutex;

use tauri::Manager;

struct AppIconState(Mutex<Option<String>>);

#[tauri::command]
async fn system_font_families() -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        font_kit::source::SystemSource::new()
            .all_families()
            .map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

fn icon_name(icon: &str) -> &'static str {
    if icon == "daylight" {
        "daylight"
    } else {
        "midnight"
    }
}

fn icon_bytes(icon: &str) -> &'static [u8] {
    match icon_name(icon) {
        "daylight" => include_bytes!("../icons/app-icon-daylight.png"),
        _ => include_bytes!("../icons/app-icon-midnight.png"),
    }
}

fn icon_config_path(app: &tauri::AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|dir| dir.join("app-icon"))
}

fn read_saved_icon(app: &tauri::AppHandle) -> Option<String> {
    let path = icon_config_path(app)?;
    let value = std::fs::read_to_string(path).ok()?;
    Some(icon_name(value.trim()).to_string())
}

fn save_icon(app: &tauri::AppHandle, icon: &str) {
    let Some(path) = icon_config_path(app) else {
        return;
    };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let _ = std::fs::write(path, icon_name(icon));
}

#[cfg(target_os = "macos")]
fn app_bundle_path() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let mut current = exe.parent()?;
    loop {
        if current.extension().and_then(|ext| ext.to_str()) == Some("app") {
            return Some(current.to_path_buf());
        }
        current = current.parent()?;
    }
}

#[cfg(target_os = "macos")]
fn apply_icon_on_main(bytes: &'static [u8], bundle: Option<PathBuf>) {
    use objc2::{AllocAnyThread, MainThreadMarker};
    use objc2_app_kit::{
        NSApplication, NSImage, NSWorkspace, NSWorkspaceIconCreationOptions,
    };
    use objc2_foundation::{NSData, NSString};

    let Some(mtm) = MainThreadMarker::new() else {
        return;
    };
    let data = NSData::with_bytes(bytes);
    let Some(image) = NSImage::initWithData(NSImage::alloc(), &data) else {
        return;
    };
    let application = NSApplication::sharedApplication(mtm);
    // SAFETY: Called on the main thread with a valid NSImage.
    unsafe {
        application.setApplicationIconImage(Some(&image));
    }
    // Give the .app bundle the same icon so Finder and the Dock keep the
    // chosen artwork while the app is closed or between launches.
    if let Some(bundle) = bundle {
        let path = NSString::from_str(bundle.to_string_lossy().as_ref());
        let _ = NSWorkspace::sharedWorkspace().setIcon_forFile_options(
            Some(&image),
            &path,
            NSWorkspaceIconCreationOptions::empty(),
        );
    }
}

#[cfg(target_os = "macos")]
fn apply_native_icon(app: &tauri::AppHandle, bytes: &'static [u8]) -> Result<(), String> {
    let bundle = app_bundle_path();
    if objc2::MainThreadMarker::new().is_some() {
        apply_icon_on_main(bytes, bundle);
        return Ok(());
    }
    app.run_on_main_thread(move || apply_icon_on_main(bytes, bundle))
        .map_err(|error| error.to_string())
}

#[cfg(not(target_os = "macos"))]
fn apply_native_icon(app: &tauri::AppHandle, bytes: &'static [u8]) -> Result<(), String> {
    use tauri::image::Image;

    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };
    let image = Image::from_bytes(bytes).map_err(|error| error.to_string())?;
    window.set_icon(image).map_err(|error| error.to_string())
}

#[tauri::command]
fn set_app_icon(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppIconState>,
    icon: String,
) -> Result<(), String> {
    let icon = icon_name(&icon);
    if let Ok(mut current) = state.0.lock() {
        if current.as_deref() == Some(icon) {
            return Ok(());
        }
        *current = Some(icon.to_string());
    }
    save_icon(&app, icon);
    apply_native_icon(&app, icon_bytes(icon))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_websocket::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![system_font_families, set_app_icon])
        .setup(|app| {
            #[cfg(target_os = "windows")]
            if let Some(window) = app.get_webview_window("main") {
                window.set_decorations(false)?;
            }

            let saved = read_saved_icon(app.handle());
            #[cfg(target_os = "macos")]
            if saved.as_deref() == Some("daylight") {
                let _ = apply_native_icon(app.handle(), icon_bytes("daylight"));
            }
            #[cfg(target_os = "macos")]
            app.manage(AppIconState(Mutex::new(saved)));
            #[cfg(not(target_os = "macos"))]
            app.manage(AppIconState(Mutex::new(None::<String>)));
            Ok(())
        });

    builder
        .run(tauri::generate_context!())
        .expect("error while running Hermes desktop");
}
