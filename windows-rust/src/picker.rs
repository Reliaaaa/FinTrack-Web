//! Native save-file picker helpers.
//!
//! On Windows this calls the wide-character common dialog API directly, so
//! filenames and paths remain Unicode and no shell process is created.

use std::path::PathBuf;

#[cfg(target_os = "windows")]
#[repr(C)]
struct OpenFileNameW {
    size: u32,
    owner: *mut std::ffi::c_void,
    instance: *mut std::ffi::c_void,
    filter: *const u16,
    custom_filter: *mut u16,
    max_custom_filter: u32,
    filter_index: u32,
    file: *mut u16,
    max_file: u32,
    file_title: *mut u16,
    max_file_title: u32,
    initial_dir: *const u16,
    title: *const u16,
    flags: u32,
    file_offset: u16,
    file_extension: u16,
    default_extension: *const u16,
    custom_data: isize,
    hook: *mut std::ffi::c_void,
    template_name: *const u16,
    reserved: *mut std::ffi::c_void,
    reserved_flag: u32,
    flags_ex: u32,
}

#[cfg(target_os = "windows")]
const _: [(); 152] = [(); std::mem::size_of::<OpenFileNameW>()];

/// Show a save dialog and return the selected path.
///
/// `Ok(None)` is a normal user cancellation. `Err` means the picker could not
/// be shown or failed. Callers must create the destination with `create_new`
/// when overwrite protection is required.
pub fn save_file(suggested_name: &str, extension: &str) -> Result<Option<PathBuf>, String> {
    let extension = clean_extension(extension)?;
    #[cfg(target_os = "windows")]
    {
        windows_save(suggested_name, &extension)
    }
    #[cfg(not(target_os = "windows"))]
    {
        unix_save(suggested_name, &extension)
    }
}

/// Show an open-file dialog filtered to the supplied extensions.
///
/// As with [`save_file`], cancellation is `Ok(None)` and actual failures are
/// `Err`. Extension strings may include a leading dot.
pub fn open_file(extensions: &[&str]) -> Result<Option<PathBuf>, String> {
    let extensions = extensions
        .iter()
        .map(|ext| clean_extension(ext))
        .collect::<Result<Vec<_>, _>>()?;
    if extensions.is_empty() {
        return Err("Pilih setidaknya satu jenis file.".into());
    }
    #[cfg(target_os = "windows")]
    {
        windows_open(&extensions)
    }
    #[cfg(not(target_os = "windows"))]
    {
        unix_open(&extensions)
    }
}

fn clean_extension(extension: &str) -> Result<String, String> {
    let ext = extension.trim().trim_start_matches('.');
    if ext.is_empty() || !ext.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err("Ekstensi file tidak valid.".into());
    }
    Ok(ext.to_ascii_lowercase())
}

#[cfg(target_os = "windows")]
fn windows_save(suggested_name: &str, extension: &str) -> Result<Option<PathBuf>, String> {
    #[link(name = "comdlg32")]
    unsafe extern "system" {
        fn GetSaveFileNameW(ofn: *mut OpenFileNameW) -> i32;
        fn CommDlgExtendedError() -> u32;
    }
    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetActiveWindow() -> *mut std::ffi::c_void;
    }

    const OFN_HIDEREADONLY: u32 = 0x0000_0004;
    const OFN_PATHMUSTEXIST: u32 = 0x0000_0800;
    const OFN_NOCHANGEDIR: u32 = 0x0000_0008;
    const FILE_BUFFER_LEN: usize = 32_768;

    let display_name = with_extension(suggested_name, extension);
    let filename = encode_wide_nul(&display_name);
    let title = encode_wide_nul("Simpan file");
    let default_ext = encode_wide_nul(extension);
    let mut file = vec![0u16; FILE_BUFFER_LEN];
    let initial_len = filename.len().min(FILE_BUFFER_LEN - 1);
    file[..initial_len].copy_from_slice(&filename[..initial_len]);
    let filter = filter_wide(&[(format!("File {extension}"), vec![format!("*.{extension}")])]);
    let mut ofn = OpenFileNameW {
        size: std::mem::size_of::<OpenFileNameW>() as u32,
        owner: unsafe { GetActiveWindow() },
        instance: std::ptr::null_mut(),
        filter: filter.as_ptr(),
        custom_filter: std::ptr::null_mut(),
        max_custom_filter: 0,
        filter_index: 1,
        file: file.as_mut_ptr(),
        max_file: file.len() as u32,
        file_title: std::ptr::null_mut(),
        max_file_title: 0,
        initial_dir: std::ptr::null(),
        title: title.as_ptr(),
        flags: OFN_HIDEREADONLY | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR,
        file_offset: 0,
        file_extension: 0,
        default_extension: default_ext.as_ptr(),
        custom_data: 0,
        hook: std::ptr::null_mut(),
        template_name: std::ptr::null(),
        reserved: std::ptr::null_mut(),
        reserved_flag: 0,
        flags_ex: 0,
    };
    let accepted = unsafe { GetSaveFileNameW(&mut ofn) };
    if accepted != 0 {
        let end = file.iter().position(|c| *c == 0).unwrap_or(file.len());
        let path =
            String::from_utf16(&file[..end]).map_err(|e| format!("Jalur file tidak valid: {e}"))?;
        return Ok(Some(PathBuf::from(path)));
    }
    let code = unsafe { CommDlgExtendedError() };
    if code == 0 {
        Ok(None)
    } else {
        Err(format!("Dialog simpan gagal (kode Windows {code:#06x})."))
    }
}

#[cfg(target_os = "windows")]
fn encode_wide_nul(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}

#[cfg(target_os = "windows")]
fn filter_wide(filters: &[(String, Vec<String>)]) -> Vec<u16> {
    let mut wide = Vec::new();
    for (label, patterns) in filters {
        wide.extend(label.encode_utf16());
        wide.push(0);
        wide.extend(patterns.join(";").encode_utf16());
        wide.push(0);
    }
    wide.push(0);
    wide
}

#[cfg(target_os = "windows")]
fn windows_open(extensions: &[String]) -> Result<Option<PathBuf>, String> {
    #[link(name = "comdlg32")]
    unsafe extern "system" {
        fn GetOpenFileNameW(ofn: *mut OpenFileNameW) -> i32;
        fn CommDlgExtendedError() -> u32;
    }
    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetActiveWindow() -> *mut std::ffi::c_void;
    }
    let label = if extensions.iter().all(|ext| ext == "json") {
        "Cadangan JSON"
    } else {
        "Gambar struk"
    };
    let mut filter_groups = vec![(
        label.to_string(),
        extensions
            .iter()
            .map(|ext| format!("*.{ext}"))
            .collect::<Vec<_>>(),
    )];
    filter_groups.extend(
        extensions
            .iter()
            .map(|ext| (format!("File {ext}"), vec![format!("*.{ext}")])),
    );
    let filters = filter_wide(&filter_groups);
    let title = encode_wide_nul("Pilih file");
    let mut file = vec![0u16; 32_768];
    let mut ofn = OpenFileNameW {
        size: std::mem::size_of::<OpenFileNameW>() as u32,
        owner: unsafe { GetActiveWindow() },
        instance: std::ptr::null_mut(),
        filter: filters.as_ptr(),
        custom_filter: std::ptr::null_mut(),
        max_custom_filter: 0,
        filter_index: 1,
        file: file.as_mut_ptr(),
        max_file: file.len() as u32,
        file_title: std::ptr::null_mut(),
        max_file_title: 0,
        initial_dir: std::ptr::null(),
        title: title.as_ptr(),
        flags: 0x0000_0008 | 0x0000_0800 | 0x0000_1000,
        file_offset: 0,
        file_extension: 0,
        default_extension: std::ptr::null(),
        custom_data: 0,
        hook: std::ptr::null_mut(),
        template_name: std::ptr::null(),
        reserved: std::ptr::null_mut(),
        reserved_flag: 0,
        flags_ex: 0,
    };
    let accepted = unsafe { GetOpenFileNameW(&mut ofn) };
    if accepted != 0 {
        let end = file.iter().position(|c| *c == 0).unwrap_or(file.len());
        let path =
            String::from_utf16(&file[..end]).map_err(|e| format!("Jalur file tidak valid: {e}"))?;
        return Ok(Some(PathBuf::from(path)));
    }
    let code = unsafe { CommDlgExtendedError() };
    if code == 0 {
        Ok(None)
    } else {
        Err(format!("Dialog buka gagal (kode Windows {code:#06x})."))
    }
}

#[cfg(not(target_os = "windows"))]
fn unix_save(suggested_name: &str, extension: &str) -> Result<Option<PathBuf>, String> {
    use std::process::Command;

    let suggested = with_extension(suggested_name, extension);
    if executable_in_path("zenity") {
        let filter = format!("*.{extension}");
        let result = Command::new("zenity")
            .args([
                "--file-selection",
                "--save",
                "--title=Simpan file",
                &format!("--filename={suggested}"),
                &format!("--file-filter={filter}"),
            ])
            .output()
            .map_err(|e| format!("Gagal membuka dialog file: {e}"))?;
        return dialog_result(result.status.success(), result.status.code(), result.stdout);
    }
    if executable_in_path("kdialog") {
        let result = Command::new("kdialog")
            .args([
                "--getsavefilename",
                &suggested,
                &format!("*.{extension}|File {extension}"),
            ])
            .output()
            .map_err(|e| format!("Gagal membuka dialog file: {e}"))?;
        return dialog_result(result.status.success(), result.status.code(), result.stdout);
    }
    Err("Dialog simpan tidak tersedia; masukkan lokasi file secara manual.".into())
}

#[cfg(not(target_os = "windows"))]
fn unix_open(extensions: &[String]) -> Result<Option<PathBuf>, String> {
    use std::process::Command;
    let patterns = extensions
        .iter()
        .map(|ext| format!("*.{ext}"))
        .collect::<Vec<_>>();
    let filter = patterns.join(" ");
    if executable_in_path("zenity") {
        let result = Command::new("zenity")
            .args([
                "--file-selection",
                "--title=Pilih file",
                &format!("--file-filter={filter}"),
            ])
            .output()
            .map_err(|e| format!("Gagal membuka dialog file: {e}"))?;
        return dialog_result(result.status.success(), result.status.code(), result.stdout);
    }
    if executable_in_path("kdialog") {
        let result = Command::new("kdialog")
            .args(["--getopenfilename", "", &format!("{filter}|File")])
            .output()
            .map_err(|e| format!("Gagal membuka dialog file: {e}"))?;
        return dialog_result(result.status.success(), result.status.code(), result.stdout);
    }
    Err("Dialog pilih file tidak tersedia; masukkan lokasi file secara manual.".into())
}

#[cfg(not(target_os = "windows"))]
fn dialog_result(
    success: bool,
    code: Option<i32>,
    output: Vec<u8>,
) -> Result<Option<PathBuf>, String> {
    if success {
        let text = String::from_utf8(output).map_err(|e| format!("Jalur file tidak valid: {e}"))?;
        let path = text.trim_end_matches(['\r', '\n']);
        if path.is_empty() {
            Ok(None)
        } else {
            Ok(Some(PathBuf::from(path)))
        }
    } else if code == Some(1) || code == Some(5) {
        Ok(None)
    } else {
        Err(format!("Dialog simpan gagal (kode proses {code:?})."))
    }
}

fn with_extension(name: &str, extension: &str) -> String {
    let base = name.trim().trim_end_matches('.');
    if base
        .to_ascii_lowercase()
        .ends_with(&format!(".{extension}"))
    {
        base.to_string()
    } else {
        format!("{base}.{extension}")
    }
}

#[cfg(not(target_os = "windows"))]
fn executable_in_path(name: &str) -> bool {
    std::env::var_os("PATH")
        .is_some_and(|paths| std::env::split_paths(&paths).any(|dir| dir.join(name).is_file()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extension_is_sanitized_and_added_once() {
        assert_eq!(clean_extension(".JSON").unwrap(), "json");
        assert_eq!(with_extension("backup.json", "json"), "backup.json");
        assert_eq!(with_extension("backup", "json"), "backup.json");
        assert!(clean_extension("../json").is_err());
    }

    #[cfg(not(target_os = "windows"))]
    #[test]
    fn dialog_cancel_is_not_an_error() {
        assert_eq!(dialog_result(false, Some(1), Vec::new()).unwrap(), None);
        assert!(dialog_result(false, Some(2), Vec::new()).is_err());
    }
}
