use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::env;
use std::fs;
use std::process;

const GENESIS_HASH: &str = "0000000000000000000000000000000000000000000000000000000000000000";

#[derive(Clone, Copy)]
struct Jurisdiction {
    code: &'static str,
    currency: &'static str,
    rate: f64,
    phrase: &'static str,
    register: &'static str,
}

fn jurisdiction_for(code: &str) -> Jurisdiction {
    match code.to_ascii_uppercase().as_str() {
        "DE" => Jurisdiction {
            code: "DE",
            currency: "EUR",
            rate: 19.0,
            phrase: "Gebrauchtgegenstände / Sonderregelung – Differenzbesteuerung nach § 25a UStG",
            register: "Ankaufsbuch (§ 25a Abs. 6 UStG)",
        },
        "GB" => Jurisdiction {
            code: "GB",
            currency: "GBP",
            rate: 20.0,
            phrase: "Second-hand goods – VAT Margin Scheme (VAT not shown separately)",
            register: "HMRC VAT Margin Scheme Stock Book",
        },
        "NL" => Jurisdiction {
            code: "NL",
            currency: "EUR",
            rate: 21.0,
            phrase: "Bijzondere regeling – gebruikte goederen (Margeregeling)",
            register: "Inkoopverklaring & Margeregeling Register",
        },
        "BE" => Jurisdiction {
            code: "BE",
            currency: "EUR",
            rate: 21.0,
            phrase: "Régime particulier – Biens d'occasion (Art. 58 §4 Code TVA)",
            register: "Registre des Achats Biens d'Occasion",
        },
        "ES" => Jurisdiction {
            code: "ES",
            currency: "EUR",
            rate: 21.0,
            phrase: "Régimen especial de bienes usados (REBU – Art. 135-139 Ley 37/1992)",
            register: "Libro Registro REBU",
        },
        "IT" => Jurisdiction {
            code: "IT",
            currency: "EUR",
            rate: 22.0,
            phrase: "Regime del margine – beni usati (Art. 36 D.L. 41/1995)",
            register: "Registro del Margine",
        },
        "AT" => Jurisdiction {
            code: "AT",
            currency: "EUR",
            rate: 20.0,
            phrase: "Differenzbesteuerung gemäß § 24 UStG",
            register: "Differenzbesteuerungs-Aufzeichnungen (§ 24 UStG)",
        },
        "US" => Jurisdiction {
            code: "US",
            currency: "USD",
            rate: 0.0,
            phrase: "Consignment / Secondhand Resale (Sales Tax per State Nexus · IRS 1099-NEC >= $600)",
            register: "Secondhand Dealer Intake Log & IRS 1099 Ledger",
        },
        _ => Jurisdiction {
            code: "FR",
            currency: "EUR",
            rate: 20.0,
            phrase: "Régime particulier – Biens d'occasion (TVA sur la marge, art. 297 A du CGI)",
            register: "Livre de Police (Art. 321-7 Code Pénal)",
        },
    }
}

fn r2(v: f64) -> f64 {
    let x = if v.is_finite() { v } else { 0.0 };
    ((x + f64::EPSILON) * 100.0).round() / 100.0
}

fn fmt_num(v: f64) -> serde_json::Value {
    if (v - v.trunc()).abs() < 1e-12 && v.abs() < 1e15 {
        json!(v as i64)
    } else {
        json!(v)
    }
}

fn compute_margin_vat(sale_gross: f64, cost: f64, jurisdiction: &str) -> serde_json::Value {
    let rule = jurisdiction_for(jurisdiction);
    let sale = sale_gross.max(0.0);
    let acq = cost.max(0.0);
    let gross_margin = r2(sale - acq);
    let taxable_margin = gross_margin.max(0.0);
    let margin_vat = if rule.rate > 0.0 {
        r2((taxable_margin * rule.rate) / (100.0 + rule.rate))
    } else {
        0.0
    };
    let standard_vat = if rule.rate > 0.0 {
        r2((sale * rule.rate) / (100.0 + rule.rate))
    } else {
        0.0
    };
    let vat_saved = r2((standard_vat - margin_vat).max(0.0));
    let net_store_profit = r2(gross_margin - margin_vat);
    json!({
        "jurisdiction": rule.code,
        "currency": rule.currency,
        "vatRatePct": fmt_num(rule.rate),
        "saleGross": fmt_num(r2(sale)),
        "acquisitionOrConsignorCost": fmt_num(r2(acq)),
        "grossMargin": fmt_num(gross_margin),
        "marginVat": fmt_num(margin_vat),
        "standardVat": fmt_num(standard_vat),
        "vatSaved": fmt_num(vat_saved),
        "netStoreProfit": fmt_num(net_store_profit),
        "statutoryInvoicePhrase": rule.phrase,
        "mandatoryRegister": rule.register,
    })
}

fn compute_consignment_split(
    sale_gross: f64,
    split_pct: f64,
    bonus_pct: f64,
    jurisdiction: &str,
) -> serde_json::Value {
    let sale = sale_gross.max(0.0);
    let cash_payout = r2((sale * split_pct.clamp(0.0, 100.0)) / 100.0);
    let store_credit_payout = r2(cash_payout * (1.0 + bonus_pct.max(0.0) / 100.0));
    let mut obj = compute_margin_vat(sale, cash_payout, jurisdiction);
    if let Some(m) = obj.as_object_mut() {
        m.insert("consignorSplitPct".into(), fmt_num(split_pct));
        m.insert("cashPayout".into(), fmt_num(cash_payout));
        m.insert("storeCreditBonusPct".into(), fmt_num(bonus_pct));
        m.insert("storeCreditPayout".into(), fmt_num(store_credit_payout));
        m.insert("cashRetainedWithStoreCredit".into(), fmt_num(cash_payout));
        m.insert(
            "markdownSchedule".into(),
            json!({
                "day0": fmt_num(r2(sale)),
                "day30": fmt_num(r2(sale * 0.80)),
                "day60": fmt_num(r2(sale * 0.60)),
                "day90Action": "EXPIRE_FOR_RETURN",
            }),
        );
    }
    obj
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct IntakeItem {
    intake_date: String,
    item_description: String,
    serial_or_sku: String,
    #[serde(default)]
    intake_mode: Option<String>,
    intake_price: f64,
    seller_ref: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct PoliceBookRow {
    shop_domain: String,
    entry_number: usize,
    intake_date: String,
    item_description: String,
    serial_or_sku: String,
    intake_mode: String,
    intake_price: f64,
    seller_ref: String,
    prev_hash: String,
    entry_hash: String,
}

fn sha256_hex(input: &str) -> String {
    let mut h = Sha256::new();
    h.update(input.as_bytes());
    let out = h.finalize();
    let mut s = String::with_capacity(64);
    for b in out {
        s.push_str(&format!("{b:02x}"));
    }
    s
}

fn compute_police_book_hash(row: &PoliceBookRow) -> String {
    let canonical = format!(
        "{}|{}|{}|{}|{}|{}|{:.2}|{}|{}",
        row.shop_domain.to_lowercase(),
        row.entry_number,
        row.intake_date,
        row.item_description.trim(),
        row.serial_or_sku.trim(),
        row.intake_mode,
        row.intake_price,
        row.seller_ref.trim(),
        row.prev_hash
    );
    sha256_hex(&canonical)
}

fn build_chain(items: &[IntakeItem], shop_domain: &str) -> Vec<PoliceBookRow> {
    let mut prev = GENESIS_HASH.to_string();
    let mut out = Vec::with_capacity(items.len());
    for (idx, it) in items.iter().enumerate() {
        let mut row = PoliceBookRow {
            shop_domain: shop_domain.to_string(),
            entry_number: idx + 1,
            intake_date: it.intake_date.clone(),
            item_description: it.item_description.clone(),
            serial_or_sku: it.serial_or_sku.clone(),
            intake_mode: it
                .intake_mode
                .clone()
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "consignment".to_string()),
            intake_price: r2(it.intake_price),
            seller_ref: it.seller_ref.clone(),
            prev_hash: prev,
            entry_hash: String::new(),
        };
        row.entry_hash = compute_police_book_hash(&row);
        prev = row.entry_hash.clone();
        out.push(row);
    }
    out
}

fn verify_chain(chain: &[PoliceBookRow]) -> (bool, Option<usize>) {
    let mut expected_prev = GENESIS_HASH;
    for (i, row) in chain.iter().enumerate() {
        let expected_num = i + 1;
        if row.entry_number != expected_num || row.prev_hash != expected_prev {
            return (false, Some(row.entry_number));
        }
        if compute_police_book_hash(row) != row.entry_hash {
            return (false, Some(row.entry_number));
        }
        expected_prev = &row.entry_hash;
    }
    (true, None)
}

fn main() {
    let argv: Vec<String> = env::args().skip(1).collect();
    if argv.iter().any(|a| a == "--version" || a == "-V") {
        println!("margin-vat-cli {}", env!("CARGO_PKG_VERSION"));
        return;
    }

    let mut pos: Vec<String> = Vec::new();
    let mut flags: HashMap<String, String> = HashMap::new();
    let mut i = 0usize;
    while i < argv.len() {
        if let Some(k) = argv[i].strip_prefix("--") {
            if let Some(next) = argv.get(i + 1)
                && !next.starts_with("--")
            {
                flags.insert(k.to_string(), next.clone());
                i += 2;
                continue;
            }
            flags.insert(k.to_string(), "true".to_string());
            i += 1;
        } else {
            pos.push(argv[i].clone());
            i += 1;
        }
    }

    let cmd = pos.first().map(String::as_str).unwrap_or("help");
    match cmd {
        "vat" => {
            let sale = flags.get("sale").and_then(|s| s.parse::<f64>().ok()).unwrap_or(450.0);
            let cost = flags.get("cost").and_then(|s| s.parse::<f64>().ok()).unwrap_or(270.0);
            let jur = flags.get("jurisdiction").map(String::as_str).unwrap_or("FR");
            println!(
                "{}",
                serde_json::to_string_pretty(&compute_margin_vat(sale, cost, jur)).unwrap()
            );
        }
        "split" => {
            let sale = flags.get("sale").and_then(|s| s.parse::<f64>().ok()).unwrap_or(450.0);
            let split = flags.get("split").and_then(|s| s.parse::<f64>().ok()).unwrap_or(60.0);
            let bonus = flags.get("bonus").and_then(|s| s.parse::<f64>().ok()).unwrap_or(15.0);
            let jur = flags.get("jurisdiction").map(String::as_str).unwrap_or("FR");
            println!(
                "{}",
                serde_json::to_string_pretty(&compute_consignment_split(sale, split, bonus, jur))
                    .unwrap()
            );
        }
        "police-book" => {
            if let Some(vpath) = flags.get("verify") {
                let raw = fs::read_to_string(vpath).unwrap_or_else(|e| {
                    eprintln!("read error {vpath}: {e}");
                    process::exit(1);
                });
                let chain: Vec<PoliceBookRow> = serde_json::from_str(&raw).unwrap_or_else(|e| {
                    eprintln!("json error: {e}");
                    process::exit(1);
                });
                let (valid, broken) = verify_chain(&chain);
                println!(
                    "{}",
                    serde_json::to_string_pretty(&json!({
                        "file": vpath,
                        "entries": chain.len(),
                        "valid": valid,
                        "brokenAtEntryNumber": broken
                    }))
                    .unwrap()
                );
                if !valid {
                    process::exit(2);
                }
            } else if let Some(ipath) = flags.get("input") {
                let raw = fs::read_to_string(ipath).unwrap_or_else(|e| {
                    eprintln!("read error {ipath}: {e}");
                    process::exit(1);
                });
                let items: Vec<IntakeItem> = serde_json::from_str(&raw).unwrap_or_else(|e| {
                    eprintln!("json error: {e}");
                    process::exit(1);
                });
                let shop = flags
                    .get("shop")
                    .map(String::as_str)
                    .unwrap_or("boutique.example");
                let chain = build_chain(&items, shop);
                println!("{}", serde_json::to_string_pretty(&chain).unwrap());
            } else {
                eprintln!("missing --input or --verify");
                process::exit(2);
            }
        }
        _ => {
            println!(
                "eu-margin-vat-livre-de-police-cli v1.0.0 (MIT)\n\
                 Commands:\n\
                   margin-vat-cli vat --sale 450 --cost 270 --jurisdiction FR\n\
                   margin-vat-cli split --sale 450 --split 60 --bonus 15 --jurisdiction DE\n\
                   margin-vat-cli police-book --input examples/sample-intake.json --shop atelier.myshopify.com\n\
                   margin-vat-cli police-book --verify <chain.json>\n\
                 \n\
                 Web Calculator: https://consign.oriancy.com/margin-vat-calculator"
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vat_and_sha256_chain_match_js_spec() {
        let fr = compute_margin_vat(450.0, 270.0, "FR");
        assert_eq!(fr["marginVat"], 30);
        assert_eq!(fr["standardVat"], 75);
        assert_eq!(fr["vatSaved"], 45);
        let de = compute_margin_vat(500.0, 300.0, "DE");
        assert_eq!(de["marginVat"], 31.93);

        let chain = build_chain(
            &[
                IntakeItem {
                    intake_date: "2026-12-01".into(),
                    item_description: "Bag".into(),
                    serial_or_sku: "SKU-1".into(),
                    intake_mode: Some("consignment".into()),
                    intake_price: 270.0,
                    seller_ref: "CON-1".into(),
                },
                IntakeItem {
                    intake_date: "2026-12-02".into(),
                    item_description: "Coat".into(),
                    serial_or_sku: "SKU-2".into(),
                    intake_mode: Some("buyout".into()),
                    intake_price: 310.0,
                    seller_ref: "CON-2".into(),
                },
            ],
            "atelier.myshopify.com",
        );
        assert_eq!(verify_chain(&chain), (true, None));
        let mut bad = chain.clone();
        bad[0].intake_price = 100.0;
        assert_eq!(verify_chain(&bad), (false, Some(1)));
    }
}
