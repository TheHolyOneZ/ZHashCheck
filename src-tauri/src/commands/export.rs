use crate::error::CmdResult;
use crate::hashing::Algo;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "camelCase")]
pub struct ExportEntry {
    pub path: String,
    #[ts(type = "number")]
    pub bytes: u64,
    pub hashes: std::collections::BTreeMap<Algo, String>,
}

#[derive(Debug, Copy, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "kebab-case")]
pub enum ExportFormat {
    Gnu,
    Bsd,
    Json,
    Csv,
    Markdown,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "camelCase")]
pub struct ExportOutput {
    pub text: String,
    pub count: u32,
}

fn bsd_name(a: Algo) -> &'static str {
    match a {
        Algo::Md5 => "MD5",
        Algo::Sha1 => "SHA1",
        Algo::Sha224 => "SHA224",
        Algo::Sha256 => "SHA256",
        Algo::Sha384 => "SHA384",
        Algo::Sha512 => "SHA512",
        Algo::Sha3_256 => "SHA3-256",
        Algo::Sha3_512 => "SHA3-512",
        Algo::Blake2b256 => "BLAKE2b-256",
        Algo::Blake2b512 => "BLAKE2b",
        Algo::Blake2s256 => "BLAKE2s-256",
        Algo::Blake3 => "BLAKE3",
        Algo::Xxh3_64 => "XXH3-64",
        Algo::Xxh3_128 => "XXH3-128",
        Algo::Crc32 => "CRC32",
    }
}

fn escape_name(path: &str) -> (bool, String) {
    if path.contains(['\\', '\n', '\r']) {
        let escaped = path
            .replace('\\', "\\\\")
            .replace('\n', "\\n")
            .replace('\r', "\\r");
        (true, escaped)
    } else {
        (false, path.to_string())
    }
}

fn used_algos(entries: &[ExportEntry]) -> BTreeSet<Algo> {
    entries
        .iter()
        .flat_map(|e| e.hashes.keys().copied())
        .collect()
}

pub fn render(entries: &[ExportEntry], format: ExportFormat, algo: Option<Algo>) -> ExportOutput {
    let mut count = 0u32;
    let text = match format {
        ExportFormat::Gnu | ExportFormat::Bsd => {
            let a = algo.unwrap_or(Algo::Sha256);
            let mut out = String::new();
            for e in entries {
                let Some(h) = e.hashes.get(&a) else { continue };
                let (escaped, name) = escape_name(&e.path);
                if escaped {
                    out.push('\\');
                }
                if format == ExportFormat::Gnu {
                    out.push_str(&format!("{h}  {name}\n"));
                } else {
                    out.push_str(&format!("{} ({name}) = {h}\n", bsd_name(a)));
                }
                count += 1;
            }
            out
        }
        ExportFormat::Json => {
            count = entries.len() as u32;
            serde_json::to_string_pretty(entries)
                .unwrap_or_else(|e| format!("{{\"error\":\"{e}\"}}"))
        }
        ExportFormat::Csv => {
            let algos = used_algos(entries);
            let mut out = String::from("path,bytes");
            for a in &algos {
                out.push(',');
                out.push_str(a.display());
            }
            out.push('\n');
            for e in entries {
                out.push_str(&csv_escape(&e.path));
                out.push(',');
                out.push_str(&e.bytes.to_string());
                for a in &algos {
                    out.push(',');
                    out.push_str(e.hashes.get(a).map(String::as_str).unwrap_or(""));
                }
                out.push('\n');
                count += 1;
            }
            out
        }
        ExportFormat::Markdown => {
            let algos = used_algos(entries);
            let mut out = String::from("| Path | Bytes |");
            for a in &algos {
                out.push_str(&format!(" {} |", a.display()));
            }
            out.push('\n');
            out.push('|');
            for _ in 0..(2 + algos.len()) {
                out.push_str("---|");
            }
            out.push('\n');
            for e in entries {
                out.push_str(&format!("| {} | {} |", md_escape(&e.path), e.bytes));
                for a in &algos {
                    out.push_str(&format!(
                        " {} |",
                        e.hashes.get(a).map(String::as_str).unwrap_or("")
                    ));
                }
                out.push('\n');
                count += 1;
            }
            out
        }
    };
    ExportOutput { text, count }
}

#[tauri::command]
pub async fn export_results(
    entries: Vec<ExportEntry>,
    format: ExportFormat,
    algo: Option<Algo>,
) -> CmdResult<ExportOutput> {
    Ok(render(&entries, format, algo))
}

fn csv_escape(s: &str) -> String {
    if s.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", s.replace('"', "\"\""))
    } else {
        s.to_string()
    }
}

fn md_escape(s: &str) -> String {
    s.replace('|', "\\|").replace('\n', " ")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::verify::parse_checksum_file;

    fn entry(path: &str, algo: Algo, hex: &str) -> ExportEntry {
        ExportEntry {
            path: path.into(),
            bytes: 3,
            hashes: [(algo, hex.to_string())].into_iter().collect(),
        }
    }

    const ABC_SHA256: &str = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    const ABC_BLAKE3: &str = "6437b3ac38465133ffb63b75273a8db548c558465d79db03fd359c6cd5bd9d85";

    #[test]
    fn count_is_the_number_of_lines_written() {
        let entries = vec![
            entry("a", Algo::Blake3, ABC_BLAKE3),
            entry("b", Algo::Blake3, ABC_BLAKE3),
        ];
        assert_eq!(
            render(&entries, ExportFormat::Gnu, Some(Algo::Sha256)).count,
            0
        );
        let out = render(&entries, ExportFormat::Gnu, Some(Algo::Blake3));
        assert_eq!(out.count, 2);
        assert_eq!(out.text.lines().count(), 2);
    }

    #[test]
    fn gnu_and_bsd_output_round_trip_through_the_parser() {
        let entries = vec![entry("dir\\odd name.txt", Algo::Sha256, ABC_SHA256)];
        for format in [ExportFormat::Gnu, ExportFormat::Bsd] {
            let out = render(&entries, format, Some(Algo::Sha256));
            let (_, parsed) = parse_checksum_file(&out.text, Some(Algo::Sha256)).unwrap();
            assert_eq!(parsed[0].path, "dir\\odd name.txt");
            assert_eq!(parsed[0].hex, ABC_SHA256);
        }
        let bsd = render(
            &[entry("x", Algo::Blake3, ABC_BLAKE3)],
            ExportFormat::Bsd,
            Some(Algo::Blake3),
        );
        assert_eq!(bsd.text, format!("BLAKE3 (x) = {ABC_BLAKE3}\n"));
    }

    #[test]
    fn csv_header_uses_algorithm_names() {
        let out = render(
            &[entry("a,b", Algo::Sha256, ABC_SHA256)],
            ExportFormat::Csv,
            None,
        );
        assert!(out.text.starts_with("path,bytes,SHA-256\n\"a,b\",3,"));
    }
}
