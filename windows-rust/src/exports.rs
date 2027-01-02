//! Small, dependency-free exports for finance data.
//!
//! The spreadsheet is an OOXML workbook with stored ZIP entries, the PDF uses
//! the built-in Helvetica font, and recurring events are emitted as iCalendar.

use crate::model::{EntryKind, FinanceData, Frequency, Recurring, RecurringKind};

/// Export transactions as a valid `.xlsx` workbook.
pub fn xlsx(data: &FinanceData) -> Vec<u8> {
    let mut rows = vec![vec![
        "Tanggal".to_string(),
        "Jenis".to_string(),
        "Judul".to_string(),
        "Kategori".to_string(),
        "Dompet".to_string(),
        "Jumlah (IDR)".to_string(),
        "Catatan".to_string(),
        "Dompet tujuan".to_string(),
    ]];
    for entry in &data.entries {
        let kind = match entry.kind {
            EntryKind::Income => "Pemasukan",
            EntryKind::Expense => "Pengeluaran",
            EntryKind::Transfer => "Transfer",
        };
        let wallet = data
            .wallets
            .iter()
            .find(|wallet| wallet.id == entry.wallet_id)
            .map(|wallet| wallet.name.as_str())
            .unwrap_or("(dompet dihapus)");
        let target_wallet = entry
            .target_wallet_id
            .as_deref()
            .and_then(|id| data.wallets.iter().find(|wallet| wallet.id == id))
            .map(|wallet| wallet.name.as_str())
            .unwrap_or("");
        let wallet_display = if target_wallet.is_empty() {
            wallet.to_string()
        } else {
            format!("{wallet} -> {target_wallet}")
        };
        rows.push(vec![
            entry.date.clone(),
            kind.into(),
            entry.title.clone(),
            entry.category.clone(),
            wallet_display,
            entry.amount.to_string(),
            entry.note.clone().unwrap_or_default(),
            target_wallet.into(),
        ]);
    }
    let income: i64 = data
        .entries
        .iter()
        .filter(|entry| entry.kind == EntryKind::Income)
        .fold(0i64, |total, entry| total.saturating_add(entry.amount));
    let expense: i64 = data
        .entries
        .iter()
        .filter(|entry| entry.kind == EntryKind::Expense)
        .fold(0i64, |total, entry| total.saturating_add(entry.amount));
    for (label, amount) in [
        ("TOTAL PEMASUKAN", income),
        ("TOTAL PENGELUARAN", expense),
        ("SALDO BERSIH", income.saturating_sub(expense)),
    ] {
        rows.push(vec![
            String::new(),
            String::new(),
            label.into(),
            String::new(),
            String::new(),
            amount.to_string(),
            String::new(),
            String::new(),
        ]);
    }
    let mut sheet = String::from(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>"#,
    );
    for (row_index, row) in rows.iter().enumerate() {
        sheet.push_str(&format!("<row r=\"{}\">", row_index + 1));
        for (column_index, value) in row.iter().enumerate() {
            let reference = format!("{}{}", column_name(column_index + 1), row_index + 1);
            if row_index > 0 && column_index == 5 {
                // Excel preserves only 15 significant decimal digits in numeric cells.
                // Keep unusually large aggregate totals exact by storing them as text.
                let exceeds_excel_precision = value
                    .parse::<i64>()
                    .is_ok_and(|amount| amount.unsigned_abs().to_string().len() > 15);
                if exceeds_excel_precision {
                    sheet.push_str(&format!(
                        "<c r=\"{reference}\" t=\"inlineStr\"><is><t>{}</t></is></c>",
                        xml_escape(value)
                    ));
                } else {
                    sheet.push_str(&format!("<c r=\"{reference}\"><v>{value}</v></c>"));
                }
            } else {
                sheet.push_str(&format!(
                    "<c r=\"{reference}\" t=\"inlineStr\"><is><t xml:space=\"preserve\">{}</t></is></c>",
                    xml_escape(value)
                ));
            }
        }
        sheet.push_str("</row>");
    }
    sheet.push_str("</sheetData></worksheet>");
    let files = [
        (
            "[Content_Types].xml",
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>"#,
        ),
        (
            "_rels/.rels",
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>"#,
        ),
        (
            "xl/workbook.xml",
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Transaksi" sheetId="1" r:id="rId1"/></sheets></workbook>"#,
        ),
        (
            "xl/_rels/workbook.xml.rels",
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>"#,
        ),
        ("xl/worksheets/sheet1.xml", sheet.as_str()),
    ];
    zip_stored(&files)
}

/// Export a compact, paginated transaction report as a PDF document.
pub fn pdf(data: &FinanceData) -> Vec<u8> {
    let mut lines = vec![format!("FinTrack - Laporan transaksi: {}", data.name)];
    lines.push(
        "Tanggal       Jenis         Judul / kategori / dompet                         Jumlah IDR"
            .into(),
    );
    lines.push("----------------------------------------------------------------------------------------------".into());
    if data.entries.is_empty() {
        lines.push("Belum ada transaksi.".into());
    } else {
        for entry in &data.entries {
            let kind = match entry.kind {
                EntryKind::Income => "Pemasukan",
                EntryKind::Expense => "Pengeluaran",
                EntryKind::Transfer => "Transfer",
            };
            let wallet = data
                .wallets
                .iter()
                .find(|wallet| wallet.id == entry.wallet_id)
                .map(|wallet| wallet.name.as_str())
                .unwrap_or("(dompet dihapus)");
            let wallet_display = entry
                .target_wallet_id
                .as_deref()
                .and_then(|id| data.wallets.iter().find(|wallet| wallet.id == id))
                .map(|target| format!("{wallet} -> {}", target.name))
                .unwrap_or_else(|| wallet.to_string());
            let title = format!("{} / {} [{}]", entry.title, entry.category, wallet_display);
            lines.push(format!(
                "{}  {:<12} {:<50} {:>14}",
                entry.date,
                kind,
                truncate(&title, 50),
                entry.amount
            ));
            if let Some(note) = entry.note.as_deref().filter(|note| !note.is_empty()) {
                lines.push(format!("  Catatan: {}", truncate(note, 100)));
            }
        }
    }
    let income: i64 = data
        .entries
        .iter()
        .filter(|entry| entry.kind == EntryKind::Income)
        .fold(0i64, |total, entry| total.saturating_add(entry.amount));
    let expense: i64 = data
        .entries
        .iter()
        .filter(|entry| entry.kind == EntryKind::Expense)
        .fold(0i64, |total, entry| total.saturating_add(entry.amount));
    lines.push("----------------------------------------------------------------------------------------------".into());
    lines.push(format!("Total pemasukan: {income} IDR"));
    lines.push(format!("Total pengeluaran: {expense} IDR"));
    lines.push(format!(
        "Saldo bersih: {} IDR",
        income.saturating_sub(expense)
    ));
    let pages: Vec<Vec<String>> = lines.chunks(48).map(|chunk| chunk.to_vec()).collect();
    pdf_pages(&pages)
}

/// Export a recurring item to an iCalendar VEVENT.
pub fn ics(item: &Recurring) -> String {
    let frequency = match item.frequency {
        Frequency::Weekly => "WEEKLY",
        Frequency::Monthly => "MONTHLY",
        Frequency::Yearly => "YEARLY",
    };
    let kind = match item.kind {
        RecurringKind::Income => "Pemasukan",
        RecurringKind::Expense => "Pengeluaran",
    };
    let status = if item.active {
        "CONFIRMED"
    } else {
        "CANCELLED"
    };
    let date = item.next_date.replace('-', "");
    let calendar = format!(
        "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//FinTrack//Recurring Export//ID\r\nCALSCALE:GREGORIAN\r\nBEGIN:VEVENT\r\nUID:{}@fintrack\r\nDTSTAMP:{}\r\nDTSTART;VALUE=DATE:{}\r\nSUMMARY:{}\r\nDESCRIPTION:{}\r\nRRULE:FREQ={}\r\nSTATUS:{}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n",
        ics_escape(&item.id),
        chrono::Utc::now().format("%Y%m%dT%H%M%SZ"),
        date,
        ics_escape(&item.title),
        ics_escape(&format!("{kind}: {} IDR; Kategori: {}", item.amount, item.category)),
        frequency,
        status
    );
    calendar
        .split("\r\n")
        .map(fold_ics_line)
        .collect::<Vec<_>>()
        .join("\r\n")
}

/// RFC 5545 content lines are limited to 75 octets; a continuation starts with one space.
fn fold_ics_line(line: &str) -> String {
    let mut output = String::new();
    let mut bytes = 0usize;
    for character in line.chars() {
        let size = character.len_utf8();
        if bytes + size > 75 {
            output.push_str("\r\n ");
            bytes = 1;
        }
        output.push(character);
        bytes += size;
    }
    output
}

fn xml_escape(input: &str) -> String {
    input
        .chars()
        .filter(|ch| matches!(*ch, '\t' | '\n' | '\r' | '\u{20}'..='\u{d7ff}' | '\u{e000}'..='\u{fffd}' | '\u{10000}'..='\u{10ffff}'))
        .collect::<String>()
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

fn ics_escape(input: &str) -> String {
    input
        .replace('\\', "\\\\")
        .replace(';', "\\;")
        .replace(',', "\\,")
        .replace('\r', "")
        .replace('\n', "\\n")
}

fn column_name(mut number: usize) -> String {
    let mut result = String::new();
    while number > 0 {
        number -= 1;
        result.insert(0, (b'A' + (number % 26) as u8) as char);
        number /= 26;
    }
    result
}

fn truncate(text: &str, max_chars: usize) -> String {
    let chars: Vec<_> = text.chars().collect();
    if chars.len() <= max_chars {
        text.to_string()
    } else {
        chars[..max_chars.saturating_sub(1)]
            .iter()
            .collect::<String>()
            + "…"
    }
}

fn pdf_pages(pages: &[Vec<String>]) -> Vec<u8> {
    let mut objects = vec![String::new(); 3 + pages.len() * 2];
    objects[0] = "<< /Type /Catalog /Pages 2 0 R >>".into();
    let page_refs = (0..pages.len())
        .map(|index| format!("{} 0 R", 4 + index * 2))
        .collect::<Vec<_>>()
        .join(" ");
    objects[1] = format!(
        "<< /Type /Pages /Kids [{page_refs}] /Count {} >>",
        pages.len()
    );
    objects[2] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".into();
    for (index, lines) in pages.iter().enumerate() {
        let page_object = 3 + index * 2;
        let stream_object = page_object + 1;
        let mut stream = String::from("BT\n/F1 10 Tf\n48 800 Td\n14 TL\n");
        for line in lines {
            stream.push('(');
            stream.push_str(&pdf_literal(line));
            stream.push_str(") Tj\nT*\n");
        }
        stream.push_str("ET\n");
        objects[page_object] = format!(
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 3 0 R >> >> /Contents {} 0 R >>",
            stream_object + 1
        );
        objects[stream_object] = format!(
            "<< /Length {} >>\nstream\n{}endstream",
            stream.len(),
            stream
        );
    }
    let mut pdf = b"%PDF-1.4\n%FinTrack\n".to_vec();
    let mut offsets = Vec::with_capacity(objects.len());
    for (index, object) in objects.iter().enumerate() {
        offsets.push(pdf.len());
        pdf.extend_from_slice(format!("{} 0 obj\n{}\nendobj\n", index + 1, object).as_bytes());
    }
    let xref = pdf.len();
    pdf.extend_from_slice(format!("xref\n0 {}\n", objects.len() + 1).as_bytes());
    pdf.extend_from_slice(b"0000000000 65535 f \n");
    for offset in offsets {
        pdf.extend_from_slice(format!("{offset:010} 00000 n \n").as_bytes());
    }
    pdf.extend_from_slice(
        format!(
            "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n",
            objects.len() + 1
        )
        .as_bytes(),
    );
    pdf
}

fn pdf_literal(text: &str) -> String {
    let mut result = String::new();
    for character in text.chars() {
        match character {
            '(' | ')' | '\\' => {
                result.push('\\');
                result.push(character);
            }
            '\n' | '\r' => result.push(' '),
            ' '..='~' => result.push(character),
            _ => result.push('?'),
        }
    }
    result
}

fn zip_stored(files: &[(&str, &str)]) -> Vec<u8> {
    let mut output = Vec::new();
    let mut central = Vec::new();
    for (name, contents) in files {
        let name_bytes = name.as_bytes();
        let bytes = contents.as_bytes();
        let checksum = crc32(bytes);
        let offset = output.len() as u32;
        push_u32(&mut output, 0x04034b50);
        push_u16(&mut output, 20);
        push_u16(&mut output, 0);
        push_u16(&mut output, 0);
        push_u16(&mut output, 0);
        push_u16(&mut output, 0);
        push_u32(&mut output, checksum);
        push_u32(&mut output, bytes.len() as u32);
        push_u32(&mut output, bytes.len() as u32);
        push_u16(&mut output, name_bytes.len() as u16);
        push_u16(&mut output, 0);
        output.extend_from_slice(name_bytes);
        output.extend_from_slice(bytes);

        push_u32(&mut central, 0x02014b50);
        push_u16(&mut central, 20);
        push_u16(&mut central, 20);
        push_u16(&mut central, 0);
        push_u16(&mut central, 0);
        push_u16(&mut central, 0);
        push_u16(&mut central, 0);
        push_u32(&mut central, checksum);
        push_u32(&mut central, bytes.len() as u32);
        push_u32(&mut central, bytes.len() as u32);
        push_u16(&mut central, name_bytes.len() as u16);
        push_u16(&mut central, 0);
        push_u16(&mut central, 0);
        push_u16(&mut central, 0);
        push_u16(&mut central, 0);
        push_u32(&mut central, 0);
        push_u32(&mut central, offset);
        central.extend_from_slice(name_bytes);
    }
    let central_offset = output.len() as u32;
    output.extend_from_slice(&central);
    push_u32(&mut output, 0x06054b50);
    push_u16(&mut output, 0);
    push_u16(&mut output, 0);
    push_u16(&mut output, files.len() as u16);
    push_u16(&mut output, files.len() as u16);
    push_u32(&mut output, central.len() as u32);
    push_u32(&mut output, central_offset);
    push_u16(&mut output, 0);
    output
}

fn crc32(bytes: &[u8]) -> u32 {
    let mut crc = !0u32;
    for byte in bytes {
        crc ^= u32::from(*byte);
        for _ in 0..8 {
            crc = (crc >> 1) ^ (0xedb88320 & (0u32.wrapping_sub(crc & 1)));
        }
    }
    !crc
}

fn push_u16(output: &mut Vec<u8>, value: u16) {
    output.extend_from_slice(&value.to_le_bytes());
}

fn push_u32(output: &mut Vec<u8>, value: u32) {
    output.extend_from_slice(&value.to_le_bytes());
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{Entry, Wallet, WalletKind};

    fn data() -> FinanceData {
        FinanceData {
            name: "Tes & Demo".into(),
            wallets: vec![Wallet {
                id: "w1".into(),
                name: "Tunai".into(),
                kind: WalletKind::Cash,
                opening_balance: 0,
                color: "#fff".into(),
                archived: false,
                web_archived_present: false,
                preferred_wallet_id: None,
                goal: None,
                investment_asset: None,
                opening_gold_micros: 0,
                gold_quote_per_gram: None,
                gold_cost_per_gram: None,
            }],
            entries: vec![Entry {
                id: "e1".into(),
                kind: EntryKind::Expense,
                amount: 125_000,
                wallet_id: "w1".into(),
                target_wallet_id: None,
                category: "Makan".into(),
                title: "Nasi & kopi".into(),
                note: Some("kantin".into()),
                date: "2026-12-01".into(),
                receipt: None,
                investment_grams_micros: None,
                investment_cost_basis: None,
                gold_movement: None,
                gold_source_wallet_id: None,
                web_receipt_empty: false,
            }],
            ..FinanceData::default()
        }
    }

    #[test]
    fn xlsx_has_zip_and_escaped_workbook_content() {
        let bytes = xlsx(&data());
        assert!(bytes.starts_with(b"PK\x03\x04"));
        assert!(bytes.windows(15).any(|window| window == b"xl/workbook.xml"));
        assert!(bytes.windows(5).any(|window| window == b"&amp;"));
        assert!(bytes.ends_with(b"\x00\x00"));
    }

    #[test]
    fn xlsx_preserves_unicode_and_large_summary_integers() {
        let mut data = data();
        data.entries[0].title = "東京 café".into();
        data.entries[0].amount = 100_000_000_000_000;
        let entry = data.entries[0].clone();
        for index in 1..10 {
            let mut duplicate = entry.clone();
            duplicate.id = format!("e{index}");
            data.entries.push(duplicate);
        }

        let bytes = xlsx(&data);
        let package = String::from_utf8_lossy(&bytes);
        assert!(package.contains("東京 café"));
        // Ten 100-trillion transactions sum to 1 quadrillion (16 digits),
        // which Excel would silently round if written as a numeric cell.
        assert!(
            package.contains("<c r=\"F13\" t=\"inlineStr\"><is><t>1000000000000000</t></is></c>")
        );
    }

    #[test]
    fn pdf_has_consistent_cross_reference_and_content() {
        let bytes = pdf(&data());
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.starts_with("%PDF-1.4"));
        assert!(text.contains("startxref\n"));
        assert!(text.contains("/Contents 5 0 R"));
        assert!(text.contains("125000"));
        assert!(text.ends_with("%%EOF\n"));
    }

    #[test]
    fn recurring_event_has_escaped_text_and_rule() {
        let event = Recurring {
            id: "id,1".into(),
            title: "Tagihan; listrik".into(),
            kind: RecurringKind::Expense,
            amount: 300_000,
            wallet_id: "w1".into(),
            category: "Utilitas".into(),
            frequency: Frequency::Monthly,
            next_date: "2026-12-25".into(),
            anchor_day: Some(25),
            active: true,
        };
        let text = ics(&event);
        assert!(text.contains("UID:id\\,1@fintrack"));
        assert!(text.contains("DTSTART;VALUE=DATE:20261225"));
        assert!(text.contains("SUMMARY:Tagihan\\; listrik"));
        assert!(text.contains("RRULE:FREQ=MONTHLY"));
    }

    #[test]
    fn synthetic_export_probe_checks_all_formats_independently() {
        let mut data = data();
        data.entries[0].title = "=1+1, quoted \"value\"".into();
        data.entries[0].note = Some("line one\nline two".into());
        let csv = crate::finance::export_csv(&data);
        assert!(csv.contains("'=1+1, quoted \"\"value\"\""));
        assert!(!csv.contains("line one")); // notes are intentionally outside the CSV schema.
        let workbook = xlsx(&data);
        let xml = String::from_utf8_lossy(&workbook);
        assert!(!xml.contains("&#39;"));
        assert!(xml.contains("&quot;value&quot;"));
        assert!(xml.contains("<v>125000</v>"));
        let pdf_bytes = pdf(&data);
        let report = String::from_utf8_lossy(&pdf_bytes);
        assert!(report.contains("%PDF-1.4"));
        assert!(report.contains("Total pengeluaran: 125000 IDR"));
        assert!(report.contains("Saldo bersih: -125000 IDR"));
        let event = Recurring {
            id: "long".into(),
            title: "á".repeat(100),
            kind: RecurringKind::Income,
            amount: 1,
            wallet_id: "w1".into(),
            category: "Gaji".into(),
            frequency: Frequency::Yearly,
            next_date: "2026-12-25".into(),
            anchor_day: Some(25),
            active: false,
        };
        let calendar = ics(&event);
        for line in calendar.split("\r\n") {
            assert!(
                line.len() <= 75,
                "content line exceeds 75 octets: {}",
                line.len()
            );
        }
        assert!(calendar.contains("RRULE:FREQ=YEARLY"));
        assert!(calendar.contains("STATUS:CANCELLED"));
    }
}
