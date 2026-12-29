//! Glue data → tampilan. Semua angka dihitung di sini dengan fungsi di `finance`,
//! lalu dikirim ke model Slint. Tahap B menambah halaman baru di sini (`NAV`, `build_*`).

use chrono::{Datelike, NaiveDate};
use slint::{Color, ModelRc, SharedString, VecModel};

use crate::finance::{self, BudgetStatus};
use crate::model::{parse_date, EntryKind, FinanceData, RecurringKind, WalletKind};
use crate::{
    BarMonth, BillRow, BudgetRow, CategoryRow, DonutSegment, EntryRow, KpiItem, MainWindow,
    NavItem, SavingRow, WalletRow,
};

/// Definisi navigasi dock: (id, label, ikon, tampil langsung di dock sempit).
pub const NAV: &[(&str, &str, &str, bool)] = &[
    ("dashboard", "Dasbor", "dashboard", true),
    ("transactions", "Transaksi", "transactions", true),
    ("budgets", "Anggaran", "budgets", true),
    ("investments", "Investasi", "investments", true),
    ("wallets", "Dompet", "wallets", true),
    ("recurring", "Tagihan", "recurring", false),
    ("reports", "Laporan", "reports", false),
    ("settings", "Pengaturan", "settings", false),
];

/// Judul halaman untuk topbar.
pub fn page_title(id: &str) -> &'static str {
    if !NAV.iter().any(|(nid, ..)| *nid == id) {
        return "FinTrack";
    }
    match id {
        "dashboard" => "Dasbor",
        "transactions" => "Transaksi",
        "budgets" => "Anggaran",
        "investments" => "Investasi",
        "wallets" => "Dompet & Akun",
        "recurring" => "Tagihan Berulang",
        "reports" => "Laporan & Analitik",
        "settings" => "Pengaturan",
        _ => "FinTrack",
    }
}

/// Item menu "Lainnya" (versi sempit) menyala bila halaman aktif tidak ada di dock sempit.
pub fn is_in_more_menu(id: &str) -> bool {
    NAV.iter()
        .any(|(nid, _, _, compact)| *nid == id && !compact)
}

/// Warna token spec (ARGB lewat `from_rgb_u8`).
pub fn hex_color(hex: &str) -> Color {
    let h = hex.trim_start_matches('#');
    let v = u32::from_str_radix(h, 16).unwrap_or(0x808080);
    Color::from_rgb_u8((v >> 16) as u8, (v >> 8) as u8, v as u8)
}

const PALETTE_DONUT: [&str; 6] = ["#375534", "#aec3b0", "#6b9071", "#e3eed4", "", "#0f2a1d"];
const WALLET_FALLBACK: &str = "#6b9071";

// ---------- Format ----------

/// Ringkas: "Rp 6,87 jt" (≥1 juta) atau "Rp 450 rb" (≥1 ribu).
pub fn format_compact(amount: i64) -> String {
    let a = amount.unsigned_abs() as f64;
    let sign = if amount < 0 { "-" } else { "" };
    if a >= 1_000_000.0 {
        format!("{sign}Rp {} jt", fmt_dec(a / 1_000_000.0, 2))
    } else if a >= 1_000.0 {
        format!("{sign}Rp {} rb", fmt_dec(a / 1_000.0, 0))
    } else {
        format!("{sign}Rp {}", a as i64)
    }
}

/// Angka sumbu grafik: "16 jt", "4 rb", atau angka biasa.
pub fn format_axis(v: f64) -> String {
    if v >= 1_000_000.0 {
        format!("{} jt", fmt_dec(v / 1_000_000.0, 1))
    } else if v >= 1_000.0 {
        format!("{} rb", fmt_dec(v / 1_000.0, 0))
    } else {
        format!("{}", v.round() as i64)
    }
}

/// Desimal dengan koma dan nol di belakang dibuang ("6,87", "16", "2,5").
fn fmt_dec(v: f64, digits: usize) -> String {
    let s = format!("{v:.digits$}");
    let s = if s.contains('.') {
        s.trim_end_matches('0').trim_end_matches('.').to_string()
    } else {
        s
    };
    s.replace('.', ",")
}

pub fn month_label(key: &str) -> String {
    const SHORT: [&str; 12] = [
        "Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
    ];
    let m: usize = key.get(5..7).and_then(|s| s.parse().ok()).unwrap_or(1);
    SHORT[(m.clamp(1, 12)) - 1].to_string()
}

/// "November 2026" dari `YYYY-MM`.
pub fn month_long(key: &str) -> String {
    const LONG: [&str; 12] = [
        "Januari",
        "Februari",
        "Maret",
        "April",
        "Mei",
        "Juni",
        "Juli",
        "Agustus",
        "September",
        "Oktober",
        "November",
        "Desember",
    ];
    let y = key.get(..4).unwrap_or("");
    let m: usize = key.get(5..7).and_then(|s| s.parse().ok()).unwrap_or(1);
    format!("{} {y}", LONG[m.clamp(1, 12) - 1])
}

/// "20 Nov 2026" dari `YYYY-MM-DD`.
pub fn date_label(date: &str) -> String {
    match parse_date(date) {
        Some(d) => format!(
            "{} {} {}",
            d.day(),
            month_label(&d.format("%Y-%m").to_string()),
            d.year()
        ),
        None => date.to_string(),
    }
}

fn month_key(today: NaiveDate) -> String {
    today.format("%Y-%m").to_string()
}

/// Batas nilai sumbu: langkah "rapi" (1, 2, 2,5, 4, 5, 10 × 10^n) sehingga 4 langkah ≥ nilai maks.
pub fn axis_max(max: i64) -> f64 {
    if max <= 0 {
        return 4.0;
    }
    let raw = max as f64 / 4.0;
    let mag = 10f64.powf(raw.log10().floor());
    let step = [1.0, 2.0, 2.5, 4.0, 5.0, 10.0]
        .iter()
        .map(|m| m * mag)
        .find(|s| *s >= raw)
        .unwrap_or(raw);
    step * 4.0
}

// ---------- Donat ----------

/// Path SVG untuk satu irisan donat (pusat (R,R), radius luar R, dalam 0,66·R).
fn donut_path(start: f64, sweep: f64, r_out: f64) -> String {
    let c = r_out;
    let r_in = r_out * 0.66;
    let steps = ((sweep.to_degrees() / 3.0).ceil() as usize).max(2);
    let pt = |r: f64, a: f64| (c + r * a.cos(), c + r * a.sin());
    let mut s = String::new();
    let (x0, y0) = pt(r_out, start);
    s.push_str(&format!("M {x0:.2} {y0:.2} "));
    for i in 1..=steps {
        let a = start + sweep * i as f64 / steps as f64;
        let (x, y) = pt(r_out, a);
        s.push_str(&format!("L {x:.2} {y:.2} "));
    }
    for i in (0..=steps).rev() {
        let a = start + sweep * i as f64 / steps as f64;
        let (x, y) = pt(r_in, a);
        s.push_str(&format!("L {x:.2} {y:.2} "));
    }
    s.push('Z');
    s
}

// ---------- Dasbor ----------

/// Seluruh isi halaman Dasbor dalam bentuk yang sudah diformat (tanpa tipe Slint).
pub struct DashboardView {
    pub eyebrow: String,
    pub title: String,
    pub description: String,
    pub kpis: Vec<KpiItem>,
    pub wallets: Vec<WalletRow>,
    pub digital_total: String,
    pub cash_total: String,
    pub recent: Vec<EntryRow>,
    pub savings: Vec<SavingRow>,
    pub donut: Vec<DonutSegment>,
    pub donut_total: String,
    pub donut_month: String,
    pub categories: Vec<CategoryRow>,
    pub bars: Vec<BarMonth>,
    pub axis: Vec<String>,
    pub bar_labels: Vec<String>,
    pub bills: Vec<BillRow>,
    pub bills_total: String,
    pub budgets: Vec<BudgetRow>,
    pub budget_alert: bool,
    pub initial: String,
}

pub fn build_dashboard(data: &FinanceData, today: NaiveDate) -> DashboardView {
    let month = month_key(today);
    let month_name = month_long(&month);
    let name = if data.name.trim().is_empty() {
        "FinTrack".to_string()
    } else {
        data.name.clone()
    };
    let initial = name
        .chars()
        .next()
        .map(|c| c.to_uppercase().to_string())
        .unwrap_or("F".into());

    // KPI
    let active_wallets: Vec<_> = data.wallets.iter().filter(|w| !w.archived).collect();
    let cash_wallets = active_wallets
        .iter()
        .filter(|w| w.kind != WalletKind::Investment)
        .count();
    let savings_count = active_wallets
        .iter()
        .filter(|w| {
            w.kind == WalletKind::Investment
                && w.investment_asset != Some(crate::model::InvestmentAsset::Gold)
        })
        .count();
    let gold_count = active_wallets
        .iter()
        .filter(|w| w.investment_asset == Some(crate::model::InvestmentAsset::Gold))
        .count();
    let caption_wallets = if savings_count > 0 || gold_count > 0 {
        format!("{cash_wallets} dompet · {savings_count} simpanan · {gold_count} emas")
    } else {
        format!("{cash_wallets} dompet tercatat")
    };
    let income = finance::month_income(data, &month);
    let expense = finance::month_expense(data, &month);

    let month_budgets: Vec<_> = data
        .budgets
        .iter()
        .filter(|b| {
            b.limit > 0
                && if let (Some(start), Some(end)) = (&b.start_date, &b.end_date) {
                    parse_date(start).is_some_and(|start| today >= start)
                        && parse_date(end).is_some_and(|end| today <= end)
                } else {
                    b.repeat_monthly
                        && b.start_date.as_deref().is_none_or(|start| {
                            start
                                .get(..7)
                                .is_some_and(|start_month| month.as_str() >= start_month)
                        })
                        || b.period.as_deref().is_some_and(|p| p == month)
                        || b.period.is_none()
                            && b.start_date.is_none()
                            && b.end_date.is_none()
                            && !b.repeat_monthly
                }
        })
        .collect();
    let (budget_left, budget_caption) = if month_budgets.is_empty() {
        ("—".to_string(), "Belum ada anggaran".to_string())
    } else {
        let limit: i64 = month_budgets
            .iter()
            .map(|b| b.limit)
            .fold(0, i64::saturating_add);
        let spent: i64 = month_budgets
            .iter()
            .map(|b| finance::budget_usage_for_month(data, b, &month).0)
            .fold(0, i64::saturating_add);
        let pct =
            ((i128::from(spent) * 100) / i128::from(limit.max(1))).min(i128::from(i64::MAX)) as i64;
        let left = (i128::from(limit) - i128::from(spent))
            .clamp(i128::from(i64::MIN), i128::from(i64::MAX)) as i64;
        (finance::format_rupiah(left), format!("{pct}% terpakai"))
    };

    let kpis = vec![
        KpiItem {
            label: "Kekayaan bersih".into(),
            value: finance::format_rupiah(finance::net_worth(data)).into(),
            caption: caption_wallets.into(),
            icon: "wallet".into(),
            tone: "default".into(),
            primary: true,
        },
        KpiItem {
            label: "Pemasukan".into(),
            value: finance::format_rupiah(income).into(),
            caption: "Total pada bulan terpilih".into(),
            icon: "arrow-down-left".into(),
            tone: "default".into(),
            primary: false,
        },
        KpiItem {
            label: "Pengeluaran".into(),
            value: finance::format_rupiah(expense).into(),
            caption: "Total pada bulan terpilih".into(),
            icon: "arrow-up-right".into(),
            tone: "expense".into(),
            primary: false,
        },
        KpiItem {
            label: "Sisa anggaran".into(),
            value: budget_left.into(),
            caption: budget_caption.into(),
            icon: "shield-check".into(),
            tone: "budget".into(),
            primary: false,
        },
    ];

    // Saldo
    let digital: Vec<_> = active_wallets
        .iter()
        .filter(|w| matches!(w.kind, WalletKind::Bank | WalletKind::Ewallet))
        .map(|w| (w, finance::wallet_balance(data, &w.id)))
        .collect();
    let digital_sum: i64 = digital.iter().map(|(_, b)| *b).sum();
    let wallets: Vec<WalletRow> = digital
        .iter()
        .map(|(w, bal)| {
            let ratio = if digital_sum > 0 {
                (*bal as f64 / digital_sum as f64).clamp(0.0, 1.0)
            } else {
                0.0
            };
            WalletRow {
                name: w.name.clone().into(),
                value: finance::format_rupiah(*bal).into(),
                ratio: ratio as f32,
                percent: (ratio * 100.0).round() as i32,
                color: hex_color(if w.color.is_empty() {
                    WALLET_FALLBACK
                } else {
                    &w.color
                }),
            }
        })
        .collect();
    let cash_sum: i64 = active_wallets
        .iter()
        .filter(|w| w.kind == WalletKind::Cash)
        .map(|w| finance::wallet_balance(data, &w.id))
        .sum();

    // Transaksi terbaru (2 terakhir, tanggal terbaru dulu)
    let mut entries: Vec<_> = data.entries.iter().collect();
    entries.sort_by(|a, b| b.date.cmp(&a.date));
    let recent: Vec<EntryRow> = entries
        .iter()
        .take(2)
        .map(|e| {
            let kind = match e.kind {
                EntryKind::Income => "income",
                EntryKind::Expense => "expense",
                EntryKind::Transfer => "transfer",
            };
            let title = if !e.title.trim().is_empty() {
                e.title.clone()
            } else if e.kind == EntryKind::Transfer {
                "Transfer antar dompet".to_string()
            } else {
                "Transaksi".to_string()
            };
            EntryRow {
                title: title.into(),
                meta: format!("{} · {}", e.category, date_label(&e.date)).into(),
                amount: finance::format_rupiah(e.amount).into(),
                kind: kind.into(),
            }
        })
        .collect();

    // Simpanan (dompet investasi), maks 2
    let savings: Vec<SavingRow> = active_wallets
        .iter()
        .filter(|w| w.kind == WalletKind::Investment)
        .take(2)
        .map(|w| {
            let bal = if w.investment_asset == Some(crate::model::InvestmentAsset::Gold) {
                finance::gold_wallet_value(data, &w.id)
            } else {
                finance::wallet_balance(data, &w.id)
            };
            let (has_goal, ratio) = match w.goal {
                Some(g) if g > 0 => (true, (bal as f64 / g as f64).clamp(0.0, 1.0) as f32),
                _ => (false, 0.0),
            };
            SavingRow {
                name: w.name.clone().into(),
                value: finance::format_rupiah(bal).into(),
                ratio,
                has_goal,
            }
        })
        .collect();

    // Pengeluaran per kategori (bulan terpilih): 5 teratas + "Kategori lainnya"
    let mut by_cat: Vec<(String, i64)> = Vec::new();
    for e in data
        .entries
        .iter()
        .filter(|e| e.kind == EntryKind::Expense && e.date.get(..7) == Some(&month))
    {
        match by_cat.iter_mut().find(|(c, _)| *c == e.category) {
            Some(slot) => slot.1 += e.amount,
            None => by_cat.push((e.category.clone(), e.amount)),
        }
    }
    by_cat.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let total_exp: i64 = by_cat.iter().map(|(_, v)| *v).sum();
    let mut shown: Vec<(String, i64)> = by_cat.iter().take(5).cloned().collect();
    let rest: i64 = by_cat.iter().skip(5).map(|(_, v)| *v).sum();
    if rest > 0 {
        shown.push(("Kategori lainnya".to_string(), rest));
    }
    let mut donut = Vec::new();
    let mut categories = Vec::new();
    let mut start = -std::f64::consts::FRAC_PI_2;
    let mix = {
        let (a, b) = (hex_color(PALETTE_DONUT[0]), hex_color(PALETTE_DONUT[1]));
        Color::from_rgb_u8(
            ((a.red() as u16 + b.red() as u16) / 2) as u8,
            ((a.green() as u16 + b.green() as u16) / 2) as u8,
            ((a.blue() as u16 + b.blue() as u16) / 2) as u8,
        )
    };
    for (i, (name, amount)) in shown.iter().enumerate() {
        // Urutan spec: moss, mist, sage, cream, campuran moss+mist, forest (= "Kategori lainnya").
        let color = if i == 4 {
            mix
        } else {
            hex_color(PALETTE_DONUT[i.min(5)])
        };
        let sweep = *amount as f64 / total_exp.max(1) as f64 * std::f64::consts::TAU;
        donut.push(DonutSegment {
            commands: donut_path(start, sweep, 82.0).into(),
            color,
        });
        categories.push(CategoryRow {
            name: name.clone().into(),
            amount: finance::format_rupiah(*amount).into(),
            color,
        });
        start += sweep;
    }

    // Arus kas 6 bulan
    let flow = finance::cashflow_6_months(data, today);
    let peak = flow.iter().map(|(_, i, e)| (*i).max(*e)).max().unwrap_or(0);
    let max_axis = axis_max(peak);
    let bars: Vec<BarMonth> = flow
        .iter()
        .map(|(_, i, e)| BarMonth {
            label: "".into(),
            income: (*i as f64 / max_axis) as f32,
            expense: (*e as f64 / max_axis) as f32,
        })
        .collect();
    let bar_labels: Vec<String> = flow.iter().map(|(k, _, _)| month_label(k)).collect();
    let axis: Vec<String> = (0..=4)
        .rev()
        .map(|k| format_axis(max_axis * k as f64 / 4.0))
        .collect();

    // Tagihan berikutnya: jadwal pengeluaran aktif, tanggal terdekat, maks 4
    let mut bills_src: Vec<_> = data
        .recurring
        .iter()
        .filter(|r| r.active && r.kind == RecurringKind::Expense)
        .collect();
    bills_src.sort_by(|a, b| a.next_date.cmp(&b.next_date));
    let bills_sum: i64 = bills_src.iter().map(|r| r.amount).sum();
    let bills_total = format!(
        "{} · {} jadwal",
        finance::format_rupiah(bills_sum),
        bills_src.len()
    );
    let bills: Vec<BillRow> = bills_src
        .iter()
        .take(4)
        .map(|r| {
            let wallet = data
                .wallets
                .iter()
                .find(|w| w.id == r.wallet_id)
                .map(|w| w.name.as_str())
                .unwrap_or("-");
            BillRow {
                title: r.title.clone().into(),
                meta: format!("{} · {}", date_label(&r.next_date), wallet).into(),
                amount: finance::format_rupiah(r.amount).into(),
            }
        })
        .collect();

    // Status anggaran bulan ini, maks 3
    let budgets: Vec<BudgetRow> = month_budgets
        .iter()
        .take(3)
        .map(|b| {
            let (spent, pct, _) = finance::budget_usage_for_month(data, b, &month);
            BudgetRow {
                name: b
                    .title
                    .clone()
                    .filter(|t| !t.trim().is_empty())
                    .unwrap_or(b.category.clone())
                    .into(),
                percent: pct.clamp(0, i64::from(i32::MAX)) as i32,
                ratio: (pct as f32 / 100.0).min(1.0),
                spent: finance::format_rupiah(spent).into(),
                limit: finance::format_rupiah(b.limit).into(),
                range: "".into(),
            }
        })
        .collect();
    // Titik notifikasi lonceng: ada anggaran ≥80% terpakai (spec 4.4).
    let budget_alert = month_budgets
        .iter()
        .any(|b| finance::budget_usage_for_month(data, b, &month).2 != BudgetStatus::Ok);

    DashboardView {
        eyebrow: format!("Ringkasan · {month_name}"),
        title: format!("Selamat datang, {name}!"),
        description: "Pantau saldo, pengeluaran, dan tagihan dalam satu tempat.".into(),
        kpis,
        wallets,
        digital_total: finance::format_rupiah(digital_sum),
        cash_total: finance::format_rupiah(cash_sum),
        recent,
        savings,
        donut,
        donut_total: format_compact(total_exp),
        donut_month: month_name,
        categories,
        bars,
        axis,
        bar_labels,
        bills,
        bills_total,
        budgets,
        budget_alert,
        initial,
    }
}

// ---------- Terapkan ke jendela ----------

fn model<T: Clone + 'static>(items: Vec<T>) -> ModelRc<T> {
    ModelRc::new(VecModel::from(items))
}

/// Mengisi navigasi dock (sekali saat start).
pub fn apply_nav(ui: &MainWindow) {
    let items: Vec<NavItem> = NAV
        .iter()
        .map(|(id, label, icon, compact)| NavItem {
            id: (*id).into(),
            label: (*label).into(),
            icon: (*icon).into(),
            compact: *compact,
        })
        .collect();
    let compact: Vec<NavItem> = items.iter().filter(|i| i.compact).cloned().collect();
    let more: Vec<NavItem> = items.iter().filter(|i| !i.compact).cloned().collect();
    ui.set_nav_items(model(items));
    ui.set_nav_compact(model(compact));
    ui.set_nav_more(model(more));
}

/// Pindah halaman: judul topbar dan status menu "Lainnya".
pub fn apply_page(ui: &MainWindow, id: &str) {
    ui.set_page(SharedString::from(id));
    ui.set_page_title(page_title(id).into());
    ui.set_more_active(is_in_more_menu(id));
}

/// Mengisi seluruh data Dasbor ke jendela.
pub fn apply_dashboard(ui: &MainWindow, v: DashboardView) {
    ui.set_dash_eyebrow(v.eyebrow.into());
    ui.set_dash_title(v.title.into());
    ui.set_dash_description(v.description.into());
    ui.set_dash_kpis(model(v.kpis));
    ui.set_dash_wallets(model(v.wallets));
    ui.set_dash_digital_total(v.digital_total.into());
    ui.set_dash_cash_total(v.cash_total.into());
    ui.set_dash_recent(model(v.recent));
    ui.set_dash_savings(model(v.savings));
    ui.set_dash_donut(model(v.donut));
    ui.set_dash_donut_total(v.donut_total.into());
    ui.set_dash_donut_month(v.donut_month.into());
    ui.set_dash_categories(model(v.categories));
    ui.set_dash_bars(model(v.bars));
    ui.set_dash_axis(model(v.axis.into_iter().map(SharedString::from).collect()));
    ui.set_dash_bar_labels(model(
        v.bar_labels.into_iter().map(SharedString::from).collect(),
    ));
    ui.set_dash_bills(model(v.bills));
    ui.set_dash_bills_total(v.bills_total.into());
    ui.set_dash_budgets(model(v.budgets));
    ui.set_budget_alert(v.budget_alert);
    ui.set_user_initial(v.initial.into());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compact_and_axis_formats() {
        assert_eq!(format_compact(6_870_000), "Rp 6,87 jt");
        assert_eq!(format_compact(450_000), "Rp 450 rb");
        assert_eq!(format_compact(900), "Rp 900");
        assert_eq!(format_axis(16_000_000.0), "16 jt");
        assert_eq!(format_axis(4_000.0), "4 rb");
        assert_eq!(format_axis(2_500_000.0), "2,5 jt");
    }

    #[test]
    fn axis_max_is_nice_and_covers_peak() {
        assert_eq!(axis_max(14_500_000), 16_000_000.0);
        assert!(axis_max(0) > 0.0);
    }

    #[test]
    fn month_labels() {
        assert_eq!(month_label("2026-08"), "Agu");
        assert_eq!(month_long("2026-11"), "November 2026");
    }

    #[test]
    fn dashboard_builds_from_demo() {
        let today = NaiveDate::from_ymd_opt(2026, 11, 20).unwrap();
        let data = crate::demo::sample_data(today);
        let v = build_dashboard(&data, today);
        assert_eq!(v.kpis.len(), 4);
        assert_eq!(v.bars.len(), 6);
        assert_eq!(v.axis.len(), 5);
        assert!(v.recent.len() <= 2);
        assert!(v.budgets.len() <= 3);
        assert_eq!(v.title, format!("Selamat datang, {}!", data.name));
    }

    #[test]
    fn empty_data_has_no_panics() {
        let today = NaiveDate::from_ymd_opt(2026, 11, 20).unwrap();
        let v = build_dashboard(&crate::storage::initial_data(), today);
        assert!(v.donut.is_empty());
        assert!(v.bills.is_empty());
        assert_eq!(v.kpis[3].value.as_str(), "—");
    }
}
