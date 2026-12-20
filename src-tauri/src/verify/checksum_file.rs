use crate::error::{CoreError, CoreResult};
use crate::hashing::Algo;
use serde::Serialize;
use std::str::FromStr;
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, TS, Copy, PartialEq, Eq)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "lowercase")]
pub enum ChecksumKind {
    Gnu,
    Bsd,
    Mixed,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChecksumEntry {
    pub path: String,
    pub algo: Option<Algo>,
    pub hex: String,
}

impl ChecksumEntry {
    pub fn candidates(&self) -> Vec<Algo> {
        match self.algo {
            Some(a) => vec![a],
            None => Algo::from_hex_len(self.hex.len()),
        }
    }
}

pub fn hint_from_file_name(name: &str) -> Option<Algo> {
    let lower = name.trim().to_ascii_lowercase();
    let lower = lower
        .strip_suffix(".txt")
        .or_else(|| lower.strip_suffix(".asc"))
        .unwrap_or(&lower)
        .to_string();
    let mut tokens: Vec<&str> = Vec::new();
    if let Some((_, ext)) = lower.rsplit_once('.') {
        tokens.push(ext);
    }
    tokens.push(&lower);
    for token in tokens {
        let stem = token
            .strip_suffix("sums")
            .or_else(|| token.strip_suffix("sum"))
            .unwrap_or(token)
            .trim_end_matches(['.', '-', '_']);
        if stem.is_empty() {
            continue;
        }
        let algo = match stem {
            "md5" => Some(Algo::Md5),
            "sha1" | "sha-1" => Some(Algo::Sha1),
            "sha224" | "sha-224" => Some(Algo::Sha224),
            "sha256" | "sha-256" => Some(Algo::Sha256),
            "sha384" | "sha-384" => Some(Algo::Sha384),
            "sha512" | "sha-512" => Some(Algo::Sha512),
            "sha3-256" | "sha3_256" => Some(Algo::Sha3_256),
            "sha3-512" | "sha3_512" => Some(Algo::Sha3_512),
            "b3" | "blake3" => Some(Algo::Blake3),
            "b2" | "blake2" | "blake2b" | "blake2b512" | "blake2b-512" => Some(Algo::Blake2b512),
            "blake2b256" | "blake2b-256" => Some(Algo::Blake2b256),
            "blake2s" | "blake2s256" | "blake2s-256" => Some(Algo::Blake2s256),
            _ => None,
        };
        if algo.is_some() {
            return algo;
        }
    }
    None
}

pub fn parse_checksum_file(
    content: &str,
    hint: Option<Algo>,
) -> CoreResult<(ChecksumKind, Vec<ChecksumEntry>)> {
    let content = content.strip_prefix('\u{feff}').unwrap_or(content);

    let mut gnu = 0u32;
    let mut bsd = 0u32;
    let mut entries = Vec::new();
    let mut in_pgp_header = false;

    for (lineno, raw) in content.split('\n').enumerate() {
        let line = raw.strip_suffix('\r').unwrap_or(raw);
        let trimmed = line.trim();
        if trimmed == "-----BEGIN PGP SIGNED MESSAGE-----" {
            in_pgp_header = true;
            continue;
        }
        if in_pgp_header {
            if trimmed.is_empty() {
                in_pgp_header = false;
            }
            continue;
        }
        if trimmed == "-----BEGIN PGP SIGNATURE-----" {
            break;
        }
        if trimmed.is_empty() || trimmed.starts_with('#') || trimmed.starts_with(';') {
            continue;
        }
        let line = line.trim_start();

        if let Some(e) = parse_bsd(line)? {
            bsd += 1;
            entries.push(e);
            continue;
        }
        if let Some(e) = parse_gnu(line, hint)? {
            gnu += 1;
            entries.push(e);
            continue;
        }
        return Err(CoreError::InvalidChecksumFile(format!(
            "line {}: cannot parse `{}`",
            lineno + 1,
            trimmed
        )));
    }

    let kind = match (gnu, bsd) {
        (g, 0) if g > 0 => ChecksumKind::Gnu,
        (0, b) if b > 0 => ChecksumKind::Bsd,
        (g, b) if g > 0 && b > 0 => ChecksumKind::Mixed,
        _ => return Err(CoreError::InvalidChecksumFile("no entries found".into())),
    };
    Ok((kind, entries))
}

fn split_escape(line: &str) -> (bool, &str) {
    match line.strip_prefix('\\') {
        Some(rest) => (true, rest),
        None => (false, line),
    }
}

fn unescape_name(name: &str) -> String {
    let mut out = String::with_capacity(name.len());
    let mut chars = name.chars();
    while let Some(c) = chars.next() {
        if c != '\\' {
            out.push(c);
            continue;
        }
        match chars.next() {
            Some('n') => out.push('\n'),
            Some('r') => out.push('\r'),
            Some('\\') => out.push('\\'),
            Some(other) => {
                out.push('\\');
                out.push(other);
            }
            None => out.push('\\'),
        }
    }
    out
}

fn parse_bsd(line: &str) -> CoreResult<Option<ChecksumEntry>> {
    let (escaped, line) = split_escape(line);
    let Some(eq_pos) = line.rfind('=') else {
        return Ok(None);
    };
    let head = line[..eq_pos].trim_end();
    let hex = line[eq_pos + 1..].trim();

    let Some(open) = head.find('(') else {
        return Ok(None);
    };
    if !head.ends_with(')') {
        return Ok(None);
    }
    let close = head.len() - 1;
    if open >= close {
        return Ok(None);
    }

    let algo_raw = head[..open].trim();
    if algo_raw.is_empty() || algo_raw.chars().any(char::is_whitespace) {
        return Ok(None);
    }
    let raw_path = &head[open + 1..close];
    if hex.is_empty() || raw_path.is_empty() {
        return Ok(None);
    }
    let Ok(named) = Algo::from_str(algo_raw) else {
        return Ok(None);
    };
    let algo = match (named, hex.len()) {
        (Algo::Blake2b512, 64) => Algo::Blake2b256,
        (a, _) => a,
    };
    if hex.len() != algo.hex_len() {
        return Err(CoreError::InvalidChecksumFile(format!(
            "{algo_raw} expects {} hex characters, got {}",
            algo.hex_len(),
            hex.len()
        )));
    }
    hex::decode(hex).map_err(CoreError::from)?;
    let path = if escaped {
        unescape_name(raw_path)
    } else {
        raw_path.to_string()
    };
    Ok(Some(ChecksumEntry {
        path,
        algo: Some(algo),
        hex: hex.to_ascii_lowercase(),
    }))
}

fn parse_gnu(line: &str, hint: Option<Algo>) -> CoreResult<Option<ChecksumEntry>> {
    let (escaped, line) = split_escape(line);
    let Some(sep) = line.find(char::is_whitespace) else {
        return Ok(None);
    };
    let hex = &line[..sep];
    let sep_len = line[sep..].chars().next().map(char::len_utf8).unwrap_or(1);
    let mut rest = &line[sep + sep_len..];
    if let Some(stripped) = rest.strip_prefix(['*', ' ']) {
        rest = stripped;
    }
    if hex.is_empty() || rest.is_empty() {
        return Ok(None);
    }
    if !hex.chars().all(|c| c.is_ascii_hexdigit()) {
        return Ok(None);
    }
    hex::decode(hex).map_err(CoreError::from)?;
    let candidates = Algo::from_hex_len(hex.len());
    if candidates.is_empty() {
        return Err(CoreError::InvalidChecksumFile(format!(
            "cannot infer an algorithm from a {}-character hash",
            hex.len()
        )));
    }
    let algo = match hint.filter(|a| candidates.contains(a)) {
        Some(a) => Some(a),
        None if candidates.len() == 1 => candidates.first().copied(),
        None => None,
    };
    let path = if escaped {
        unescape_name(rest)
    } else {
        rest.to_string()
    };
    Ok(Some(ChecksumEntry {
        path,
        algo,
        hex: hex.to_ascii_lowercase(),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    const ABC_SHA256: &str = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    const ABC_BLAKE3: &str = "6437b3ac38465133ffb63b75273a8db548c558465d79db03fd359c6cd5bd9d85";
    const ABC_SHA3_256: &str = "3a985da74fe225b2045c172d6bd390bd855f086e3e9d525b46bfe24511431532";
    const ABC_B2_512: &str = "ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d17d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923";

    #[test]
    fn parse_gnu_sha256() {
        let body = format!("{ABC_SHA256}  abc.txt\n900150983cd24fb0d6963f7d28e17f72 *bin.dat\n");
        let (kind, entries) = parse_checksum_file(&body, Some(Algo::Sha256)).unwrap();
        assert_eq!(kind, ChecksumKind::Gnu);
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0].path, "abc.txt");
        assert_eq!(entries[0].algo, Some(Algo::Sha256));
        assert_eq!(entries[1].path, "bin.dat");
        assert_eq!(entries[1].algo, None);
        assert_eq!(entries[1].candidates(), vec![Algo::Md5, Algo::Xxh3_128]);
    }

    #[test]
    fn parse_bsd_sha256() {
        let body = format!("SHA256 (abc.txt) = {ABC_SHA256}\n");
        let (kind, entries) = parse_checksum_file(&body, None).unwrap();
        assert_eq!(kind, ChecksumKind::Bsd);
        assert_eq!(entries[0].path, "abc.txt");
        assert_eq!(entries[0].algo, Some(Algo::Sha256));
    }

    #[test]
    fn rejects_garbage() {
        let body = "this is not a checksum line\n";
        assert!(parse_checksum_file(body, Some(Algo::Sha256)).is_err());
    }

    #[test]
    fn skips_comments_and_blank() {
        let body = format!("# my checksums\n\n; another comment\n{ABC_SHA256}  a\n");
        let (_, entries) = parse_checksum_file(&body, Some(Algo::Sha256)).unwrap();
        assert_eq!(entries.len(), 1);
    }

    #[test]
    fn b3sum_output_without_extension_is_left_open() {
        let body = format!("{ABC_BLAKE3}  abc.txt\n");
        let (_, entries) = parse_checksum_file(&body, None).unwrap();
        assert_eq!(entries[0].algo, None);
        assert!(entries[0].candidates().contains(&Algo::Blake3));
        assert!(entries[0].candidates().contains(&Algo::Sha256));
    }

    #[test]
    fn b3sums_file_name_pins_blake3() {
        let hint = hint_from_file_name("B3SUMS");
        assert_eq!(hint, Some(Algo::Blake3));
        let body = format!("{ABC_BLAKE3}  abc.txt\n");
        let (_, entries) = parse_checksum_file(&body, hint).unwrap();
        assert_eq!(entries[0].algo, Some(Algo::Blake3));
    }

    #[test]
    fn b2sum_gnu_output_without_extension() {
        let body = format!("{ABC_B2_512}  abc.txt\n");
        let (_, entries) = parse_checksum_file(&body, None).unwrap();
        assert_eq!(entries[0].algo, None);
        assert!(entries[0].candidates().contains(&Algo::Blake2b512));
        let (_, pinned) = parse_checksum_file(&body, hint_from_file_name("b2sums")).unwrap();
        assert_eq!(pinned[0].algo, Some(Algo::Blake2b512));
    }

    #[test]
    fn b2sum_tag_output_means_blake2b_512() {
        let body = format!("BLAKE2b (abc.txt) = {ABC_B2_512}\n");
        let (kind, entries) = parse_checksum_file(&body, None).unwrap();
        assert_eq!(kind, ChecksumKind::Bsd);
        assert_eq!(entries[0].algo, Some(Algo::Blake2b512));
        let short = "BLAKE2b-256 (abc.txt) = bddd813c634239723171ef3fee98579b94964e3bb1cb3e427262c8c068d52319\n";
        let (_, entries) = parse_checksum_file(short, None).unwrap();
        assert_eq!(entries[0].algo, Some(Algo::Blake2b256));
    }

    #[test]
    fn sha3_output_without_extension_is_left_open() {
        let body = format!("{ABC_SHA3_256}  abc.txt\n");
        let (_, entries) = parse_checksum_file(&body, None).unwrap();
        assert_eq!(entries[0].algo, None);
        assert!(entries[0].candidates().contains(&Algo::Sha3_256));
        let tagged = format!("SHA3-256 (abc.txt) = {ABC_SHA3_256}\n");
        let (_, entries) = parse_checksum_file(&tagged, None).unwrap();
        assert_eq!(entries[0].algo, Some(Algo::Sha3_256));
    }

    #[test]
    fn file_name_hints() {
        assert_eq!(hint_from_file_name("SHA256SUMS"), Some(Algo::Sha256));
        assert_eq!(hint_from_file_name("SHA512SUMS.txt"), Some(Algo::Sha512));
        assert_eq!(hint_from_file_name("release.sha256sum"), Some(Algo::Sha256));
        assert_eq!(hint_from_file_name("release.sha1"), Some(Algo::Sha1));
        assert_eq!(hint_from_file_name("MD5SUMS"), Some(Algo::Md5));
        assert_eq!(hint_from_file_name("b3sums.txt"), Some(Algo::Blake3));
        assert_eq!(hint_from_file_name("CHECKSUMS"), None);
        assert_eq!(hint_from_file_name("checksums.txt"), None);
    }

    #[test]
    fn strips_a_leading_bom() {
        let body = format!("\u{feff}{ABC_SHA256}  abc.txt\r\n");
        let (_, entries) = parse_checksum_file(&body, Some(Algo::Sha256)).unwrap();
        assert_eq!(entries[0].path, "abc.txt");
    }

    #[test]
    fn handles_gnu_escaped_names() {
        let body = format!("\\{ABC_SHA256}  dir\\\\name\\nwith newline.txt\n");
        let (_, entries) = parse_checksum_file(&body, Some(Algo::Sha256)).unwrap();
        assert_eq!(entries[0].path, "dir\\name\nwith newline.txt");
        let tagged = format!("\\SHA256 (a\\\\b) = {ABC_SHA256}\n");
        let (_, entries) = parse_checksum_file(&tagged, None).unwrap();
        assert_eq!(entries[0].path, "a\\b");
    }

    #[test]
    fn strips_only_one_mode_marker() {
        let body =
            format!("{ABC_SHA256}  *star.txt\n{ABC_SHA256} * two.txt\n{ABC_SHA256}   spaced.txt\n");
        let (_, entries) = parse_checksum_file(&body, Some(Algo::Sha256)).unwrap();
        assert_eq!(entries[0].path, "*star.txt");
        assert_eq!(entries[1].path, " two.txt");
        assert_eq!(entries[2].path, " spaced.txt");
    }

    #[test]
    fn gnu_name_that_looks_like_a_bsd_tag_is_not_fatal() {
        let body = format!("{ABC_SHA256}  photos (2024)=final.jpg\n{ABC_SHA256}  notes (copy)\n");
        let (kind, entries) = parse_checksum_file(&body, Some(Algo::Sha256)).unwrap();
        assert_eq!(kind, ChecksumKind::Gnu);
        assert_eq!(entries[0].path, "photos (2024)=final.jpg");
        assert_eq!(entries[1].path, "notes (copy)");
    }

    #[test]
    fn unknown_bsd_algorithm_falls_through() {
        assert_eq!(parse_bsd("WHIRLPOOL (a) = 00").unwrap(), None);
    }

    #[test]
    fn reads_pgp_clearsigned_lists() {
        let body = format!(
            "-----BEGIN PGP SIGNED MESSAGE-----\nHash: SHA256\n\nSHA256 (abc.txt) = {ABC_SHA256}\n-----BEGIN PGP SIGNATURE-----\nabcdef\n-----END PGP SIGNATURE-----\n"
        );
        let (_, entries) = parse_checksum_file(&body, None).unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].path, "abc.txt");
    }
}
