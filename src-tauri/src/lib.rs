use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use base64::Engine as _;
use tauri::Manager;

struct AppIconState(Mutex<Option<String>>);

#[derive(Default)]
struct SpeechState(Mutex<Option<Arc<Mutex<Option<Child>>>>>);

static LOCAL_TRANSCRIBE_LOCK: Mutex<()> = Mutex::new(());

fn local_whisper_binary() -> Option<PathBuf> {
    for candidate in ["/opt/homebrew/bin/whisper", "/usr/local/bin/whisper"] {
        let path = PathBuf::from(candidate);
        if path.is_file() {
            return Some(path);
        }
    }
    None
}

fn transcribe_local_blocking(data_url: &str) -> Result<String, String> {
    let encoded = data_url
        .split_once(";base64,")
        .map(|(_, payload)| payload.trim())
        .ok_or_else(|| "The recording was not a valid audio payload.".to_string())?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded.as_bytes())
        .map_err(|error| format!("Could not decode the recording: {error}"))?;
    if bytes.is_empty() {
        return Err("The recording was empty.".to_string());
    }
    let mime = data_url
        .strip_prefix("data:")
        .and_then(|rest| rest.split_once(';'))
        .map(|(kind, _)| kind)
        .unwrap_or("audio/webm");
    let extension = if mime.contains("wav") {
        "wav"
    } else if mime.contains("ogg") {
        "ogg"
    } else if mime.contains("mpeg") || mime.contains("mp3") {
        "mp3"
    } else if mime.contains("mp4") || mime.contains("m4a") {
        "m4a"
    } else {
        "webm"
    };

    let whisper = local_whisper_binary().ok_or_else(|| {
        "Local transcription requires the Whisper CLI. Install it with: brew install openai-whisper"
            .to_string()
    })?;
    let _guard = LOCAL_TRANSCRIBE_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());

    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|elapsed| elapsed.as_nanos())
        .unwrap_or(0);
    let work_dir = std::env::temp_dir().join(format!("hermes-voice-{}-{stamp}", std::process::id()));
    let audio_path = work_dir.join(format!("audio.{extension}"));
    let output_dir = work_dir.join("output");
    std::fs::create_dir_all(&output_dir)
        .map_err(|error| format!("Could not prepare local transcription: {error}"))?;
    std::fs::write(&audio_path, &bytes)
        .map_err(|error| format!("Could not save the recording: {error}"))?;

    let current_path = std::env::var("PATH").unwrap_or_default();
    let path_env = if current_path.split(':').any(|part| part == "/opt/homebrew/bin") {
        current_path
    } else {
        format!("/opt/homebrew/bin:/usr/local/bin:{current_path}")
    };
    let output = Command::new(&whisper)
        .arg(&audio_path)
        .arg("--model")
        .arg("base")
        .arg("--output_format")
        .arg("txt")
        .arg("--output_dir")
        .arg(&output_dir)
        .arg("--task")
        .arg("transcribe")
        .arg("--verbose")
        .arg("False")
        .arg("--fp16")
        .arg("False")
        .env("PATH", path_env)
        .output();
    let result = match output {
        Ok(output) if output.status.success() => {
            std::fs::read_to_string(output_dir.join("audio.txt"))
                .map(|text| text.trim().to_string())
                .map_err(|error| format!("Local transcription produced no transcript: {error}"))
        }
        Ok(output) => {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let tail = stderr
                .lines()
                .rev()
                .find(|line| !line.trim().is_empty())
                .unwrap_or("Whisper exited with an error.");
            Err(format!("Local transcription failed: {tail}"))
        }
        Err(error) => Err(format!("Could not start local transcription: {error}")),
    };
    let _ = std::fs::remove_dir_all(&work_dir);
    result
}

/// Transcribe the voice recording on this Mac with local Whisper and return text.
/// Only the resulting transcript is ever sent to the Hermes gateway.
#[tauri::command]
async fn transcribe_local(data_url: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || transcribe_local_blocking(&data_url))
        .await
        .map_err(|error| format!("Local transcription task failed: {error}"))?
}

impl Drop for SpeechState {
    fn drop(&mut self) {
        if let Ok(current) = self.0.lock() {
            if let Some(slot) = current.as_ref() {
                if let Ok(mut guard) = slot.lock() {
                    if let Some(mut child) = guard.take() {
                        let _ = child.kill();
                        let _ = child.wait();
                    }
                }
            }
        }
    }
}

#[cfg(target_os = "macos")]
fn macos_voice_for(language: &str) -> Option<String> {
    let output = Command::new("/usr/bin/say")
        .arg("-v")
        .arg("?")
        .output()
        .ok()?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    let russian = language.to_lowercase().starts_with("ru");
    let preferred: &[&str] = if russian {
        &["Milena", "Yuri", "Katya"]
    } else {
        &[
            "Samantha (English (US))",
            "Daniel (English (UK))",
            "Karen",
            "Moira",
            "Tessa",
            "Eddy (English (US))",
            "Flo (English (US))",
            "Samantha",
            "Alex",
        ]
    };
    let novelty: &[&str] = &[
        "Albert",
        "Bad News",
        "Bahh",
        "Bells",
        "Boing",
        "Bubbles",
        "Cellos",
        "Fred",
        "Good News",
        "Jester",
        "Organ",
        "Superstar",
        "Trinoids",
        "Whisper",
        "Wobble",
        "Zarvox",
    ];
    let mut first_match: Option<String> = None;
    for line in stdout.lines() {
        let tokens: Vec<&str> = line.split_whitespace().collect();
        let locale_index = tokens.iter().position(|token| {
            let bytes = token.as_bytes();
            bytes.len() == 5
                && bytes[0..2].iter().all(u8::is_ascii_lowercase)
                && bytes[2] == b'_'
                && bytes[3..5].iter().all(u8::is_ascii_uppercase)
        });
        let Some(index) = locale_index else {
            continue;
        };
        let locale = tokens[index];
        if russian != locale.starts_with("ru") {
            continue;
        }
        if !russian && !locale.starts_with("en") {
            continue;
        }
        let name = tokens[..index].join(" ");
        if preferred.iter().any(|candidate| *candidate == name) {
            return Some(name);
        }
        if first_match.is_none() && !novelty.iter().any(|candidate| *candidate == name) {
            first_match = Some(name);
        }
    }
    first_match
}

#[cfg(target_os = "macos")]
fn spawn_say(text: &str, language: &str) -> Result<Child, String> {
    let mut command = Command::new("/usr/bin/say");
    if let Some(voice) = macos_voice_for(language) {
        command.arg("-v").arg(voice);
    }
    command.arg("-r").arg("190");
    let text = if text.starts_with('-') {
        format!(" {text}")
    } else {
        text.to_string()
    };
    command
        .arg(text)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|error| format!("Could not start system speech: {error}"))
}

#[tauri::command]
async fn speak_text(
    state: tauri::State<'_, SpeechState>,
    text: String,
    language: Option<String>,
) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let text = text.trim().to_string();
        if text.is_empty() {
            return Ok(());
        }
        let language = language.unwrap_or_else(|| "en".to_string());
        let slot = Arc::new(Mutex::new(None));
        {
            let mut current = state
                .0
                .lock()
                .map_err(|_| "Speech state unavailable.".to_string())?;
            if let Some(previous) = current.take() {
                if let Ok(mut guard) = previous.lock() {
                    if let Some(mut child) = guard.take() {
                        let _ = child.kill();
                        let _ = child.wait();
                    }
                }
            }
            *current = Some(slot.clone());
        }
        let child = spawn_say(&text, &language)?;
        if let Ok(mut guard) = slot.lock() {
            *guard = Some(child);
        }
        let wait_slot = slot.clone();
        tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
            loop {
                {
                    let mut guard = wait_slot
                        .lock()
                        .map_err(|_| "Speech state unavailable.".to_string())?;
                    match guard.as_mut() {
                        Some(child) => match child.try_wait() {
                            Ok(Some(_)) => {
                                *guard = None;
                                return Ok(());
                            }
                            Ok(None) => {}
                            Err(error) => {
                                *guard = None;
                                return Err(error.to_string());
                            }
                        },
                        None => return Ok(()),
                    }
                }
                thread::sleep(Duration::from_millis(50));
            }
        })
        .await
        .map_err(|error| error.to_string())?
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (state, text, language);
        Err("System speech is only available on macOS.".to_string())
    }
}

#[tauri::command]
fn stop_speech(state: tauri::State<'_, SpeechState>) -> Result<(), String> {
    let mut current = state
        .0
        .lock()
        .map_err(|_| "Speech state unavailable.".to_string())?;
    if let Some(slot) = current.take() {
        if let Ok(mut guard) = slot.lock() {
            if let Some(mut child) = guard.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
    Ok(())
}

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
        .invoke_handler(tauri::generate_handler![
            system_font_families,
            set_app_icon,
            speak_text,
            stop_speech,
            transcribe_local
        ])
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
            app.manage(SpeechState::default());
            Ok(())
        });

    builder
        .run(tauri::generate_context!())
        .expect("error while running Hermes desktop");
}
