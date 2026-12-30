//! Bounded local validation for images sent to the authenticated account API.

use std::io::Read;
use std::path::Path;

use base64::engine::general_purpose::STANDARD;
use base64::Engine as _;

pub const PROFILE_PHOTO_MAX_BYTES: usize = 256 * 1024;

pub fn validate_password_change(current: &str, new: &str) -> Result<(), String> {
    if current.is_empty() || current.chars().count() > 128 || current.len() > 72 {
        return Err("Masukkan kata sandi saat ini yang valid.".into());
    }
    if !(8..=128).contains(&new.chars().count()) || new.len() > 72 {
        return Err("Kata sandi baru harus 8–128 karakter dan maksimal 72 byte UTF-8.".into());
    }
    Ok(())
}

/// Read and validate a PNG, JPEG, or WebP before it enters the account worker.
/// The server performs the same checks again before storing the image.
pub fn read_profile_photo(path: &Path) -> Result<String, String> {
    let file = std::fs::File::open(path)
        .map_err(|_| "Tidak dapat membaca foto profil yang dipilih.".to_string())?;
    let mut bytes = Vec::new();
    file.take((PROFILE_PHOTO_MAX_BYTES + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|_| "Tidak dapat membaca foto profil yang dipilih.".to_string())?;
    profile_photo_data_url(&bytes)
}

pub fn profile_photo_data_url(bytes: &[u8]) -> Result<String, String> {
    if bytes.is_empty() || bytes.len() > PROFILE_PHOTO_MAX_BYTES {
        return Err("Ukuran foto profil maksimal 256 KB.".into());
    }
    let mime = if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        "image/png"
    } else if bytes.starts_with(&[0xff, 0xd8, 0xff]) && bytes.ends_with(&[0xff, 0xd9]) {
        "image/jpeg"
    } else if bytes.len() >= 12
        && &bytes[0..4] == b"RIFF"
        && &bytes[8..12] == b"WEBP"
        && u32::from_le_bytes(bytes[4..8].try_into().expect("four-byte RIFF length")) as usize
            == bytes.len() - 8
    {
        "image/webp"
    } else {
        return Err("Gunakan gambar PNG, JPG, atau WebP yang valid.".into());
    };
    Ok(format!("data:{mime};base64,{}", STANDARD.encode(bytes)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn profile_photo_accepts_only_bounded_supported_image_signatures() {
        let png = b"\x89PNG\r\n\x1a\nsynthetic";
        assert!(profile_photo_data_url(png)
            .unwrap()
            .starts_with("data:image/png;base64,"));

        let jpeg = [
            vec![0xff, 0xd8, 0xff],
            b"synthetic".to_vec(),
            vec![0xff, 0xd9],
        ]
        .concat();
        assert!(profile_photo_data_url(&jpeg)
            .unwrap()
            .starts_with("data:image/jpeg;base64,"));

        let mut webp = b"RIFF".to_vec();
        webp.extend_from_slice(&13u32.to_le_bytes());
        webp.extend_from_slice(b"WEBPsynthetic");
        assert!(profile_photo_data_url(&webp)
            .unwrap()
            .starts_with("data:image/webp;base64,"));

        assert!(profile_photo_data_url(b"not an image").is_err());
        assert!(profile_photo_data_url(&vec![0; PROFILE_PHOTO_MAX_BYTES + 1]).is_err());
        let mut broken_webp = webp;
        broken_webp[4] = 0;
        assert!(profile_photo_data_url(&broken_webp).is_err());
    }

    #[test]
    fn password_validation_matches_web_length_limits() {
        assert!(validate_password_change("current", "newpass1").is_ok());
        assert!(validate_password_change("", "newpass1").is_err());
        assert!(validate_password_change("current", "short").is_err());
        assert!(validate_password_change("current", &"x".repeat(73)).is_err());
        assert!(validate_password_change("current", &"é".repeat(36)).is_ok());
        assert!(validate_password_change("current", &"é".repeat(37)).is_err());
    }
}
