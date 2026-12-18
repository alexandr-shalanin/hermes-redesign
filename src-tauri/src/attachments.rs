use std::path::Path;
use std::sync::Mutex;
use tauri::ipc::{InvokeBody, Request};
use tauri_plugin_opener::OpenerExt;

// Keep copies alive while the external application reads them.
#[derive(Default)]
pub struct OpenFiles(Mutex<Vec<tempfile::TempDir>>);

fn unpack(body: &[u8]) -> Result<(&str, &[u8]), String> {
    let (name, data) = body.split_at(
        body.iter()
            .position(|b| *b == 0)
            .ok_or("Missing filename")?,
    );
    let name = std::str::from_utf8(name).map_err(|e| e.to_string())?;
    if name.is_empty()
        || name == "."
        || name == ".."
        || name.contains(['/', '\\', ':'])
        || name.chars().any(char::is_control)
        || name.ends_with([' ', '.'])
    {
        return Err("Invalid filename".into());
    }
    Ok((name, &data[1..]))
}

fn document(path: &Path) -> bool {
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    matches!(
        ext.as_str(),
        "txt"
            | "md"
            | "log"
            | "pdf"
            | "csv"
            | "tsv"
            | "json"
            | "rtf"
            | "doc"
            | "docx"
            | "ppt"
            | "pptx"
            | "xls"
            | "xlsx"
            | "pages"
            | "numbers"
            | "key"
            | "png"
            | "jpg"
            | "jpeg"
            | "gif"
            | "webp"
            | "heic"
            | "avif"
            | "bmp"
            | "tiff"
            | "svg"
            | "mp3"
            | "wav"
            | "m4a"
            | "flac"
            | "ogg"
            | "mp4"
            | "mov"
            | "mkv"
            | "webm"
            | "zip"
    )
}

#[tauri::command]
pub fn open_chat_attachment(
    app: tauri::AppHandle,
    files: tauri::State<'_, OpenFiles>,
    request: Request<'_>,
) -> Result<(), String> {
    let InvokeBody::Raw(body) = request.body() else {
        return Err("Expected binary attachment".into());
    };
    let (name, data) = unpack(body)?;
    let dir = tempfile::Builder::new()
        .prefix("hermes-file-")
        .tempdir()
        .map_err(|e| e.to_string())?;
    let path = dir.path().join(name);
    std::fs::write(&path, data).map_err(|e| e.to_string())?;
    if document(&path) {
        app.opener()
            .open_path(path.to_string_lossy(), None::<String>)
    } else {
        // Never launch scripts or unknown file types as programs.
        app.opener().reveal_item_in_dir(&path)
    }
    .map_err(|e| e.to_string())?;
    files.0.lock().map_err(|e| e.to_string())?.push(dir);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn keeps_binary_content_and_unicode_name() {
        let (name, bytes) = unpack("Фото.JPG\0a\0b".as_bytes()).unwrap();
        assert_eq!(name, "Фото.JPG");
        assert_eq!(bytes, b"a\0b");
        assert!(document(Path::new(name)));
        assert!(!document(Path::new("photo.jpg.command")));
    }
    #[test]
    fn rejects_paths_and_missing_separator() {
        for name in ["../file.txt", "/etc/test", "C:\\file.txt", "..", ""] {
            assert!(unpack(format!("{name}\0").as_bytes()).is_err());
        }
        assert!(unpack(b"file.txt").is_err());
    }
}
