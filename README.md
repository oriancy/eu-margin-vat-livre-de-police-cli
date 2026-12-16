# EU/UK VAT Margin Scheme & SHA-256 Livre de Police CLI

Zero-dependency open-source (MIT) Node.js CLI & library for **second-hand, vintage, luxury, sneaker & consignment boutiques** and commerce engineers.

Implements exact statutory EU Directive `2006/112/EC` Art. 311–341 Margin Scheme math, tamper-evident **SHA-256 hash-chained Livre de Police / Ankaufsbuch / HMRC Stock Book** verification, consignment split payouts, **+15% Buy-Sell-Trade Store Credit** modeling, and **30/60/90-day auto-markdown** schedules.

> **Interactive Browser Calculator (Zero PII, Free):** [https://consign.oriancy.com/margin-vat-calculator](https://consign.oriancy.com/margin-vat-calculator)
> **Native Shopify POS App Interactive Demo:** [https://consign.oriancy.com/app?preview=1](https://consign.oriancy.com/app?preview=1)

---

## Supported Jurisdictions

| Code | Statutory Regime | Rate | Mandatory Register |
| :--- | :--- | :---: | :--- |
| `FR` | TVA sur la marge — **Art. 297 A CGI** | 20% | Livre de Police (Art. 321-7 Code Pénal) |
| `DE` | Differenzbesteuerung — **§ 25a UStG** | 19% | Ankaufsbuch (§ 25a Abs. 6 UStG) |
| `GB` | UK **HMRC VAT Margin Scheme** | 20% | HMRC Margin Scheme Stock Book |
| `NL` | **Margeregeling** | 21% | Inkoopverklaring & Margeregeling Register |
| `BE` | **Art. 58 §4 Code TVA** | 21% | Registre des Achats Biens d'Occasion |
| `ES` | **REBU** (Art. 135–139 Ley 37/1992) | 21% | Libro Registro REBU |
| `IT` | **Regime del margine** (Art. 36 D.L. 41/1995) | 22% | Registro del Margine |
| `AT` | Differenzbesteuerung — **§ 24 UStG** | 20% | § 24 UStG Aufzeichnungen |
| `US` | State Sales Tax + **IRS 1099-NEC** (`>= $600`) | 0% VAT | Secondhand Dealer Intake Log |

## Quick Start (Node 18+, Zero Dependencies)

```bash
git clone https://github.com/oriancy/eu-margin-vat-livre-de-police-cli.git
cd eu-margin-vat-livre-de-police-cli
npm test

# 1. Calculate EU/UK Margin VAT vs Standard VAT savings
node bin/cli.mjs vat --sale 450 --cost 270 --jurisdiction FR

# 2. Model consignment split + Buy-Sell-Trade Store Credit (+15%) + 30/60/90d markdowns
node bin/cli.mjs split --sale 450 --split 60 --bonus 15 --jurisdiction DE

# 3. Generate & cryptographically verify a SHA-256 Livre de Police chain
node bin/cli.mjs police-book --input examples/sample-intake.json --shop atelier.myshopify.com > chain.json
node bin/cli.mjs police-book --verify chain.json
```

## Formula Verified Against EU Directive 2006/112/EC Art. 315

```text
grossMargin   = saleGross - acquisitionOrConsignorCost
taxableMargin = max(0, grossMargin)   // negative margins never generate negative VAT on individual scheme
marginVat     = taxableMargin * rate / (100 + rate)
```

For a **€450** second-hand bag with a **€270** consignor payout in France (20%):
- **Standard VAT (wrong on Shopify default):** `€75.00`
- **Margin Scheme VAT (Art. 297 A):** `€30.00` → **`€45.00` saved per item** (`€64,800/year` at 120 items/month).

---

## Need Production Accounting & Bank Payout Exports Today?

If you need turnkey, audit-ready exports from **any resale CSV** (Shopify, Square, Lightspeed, WooCommerce, or Excel) right now:

- **[ConsignPOS Pro — Standalone Resale Tax & Payout CLI Kit ($49 one-time, instant download)](https://buy.polar.sh/polar_cl_yqnSEEVknbYOxurP6i8rhRCWyqUPgFJjC3gxk4RYNLn)**
  - Balanced 18-column French **DGFiP FEC** (`511200` / `467000` / `707100` / `445710` + refund reversals)
  - German **DATEV SKR03** Buchungsstapel CSV (`1200` / `8220` / `1590`)
  - **ISO 20022 SEPA XML `pain.001.001.03`** bank batch upload (`0%` payout volume fees)
  - **US IRS 1099-NEC** annual consignor summary (`$600` flag) + Wise/ACH batch CSV
  - Full **SHA-256 Livre de Police** CSV/JSON generator + verifier & **57×32mm thermal barcode tags**

Or preview the native **Shopify POS Lite & Pro** app (Smart Grid counter intake, instant Shopify Store Credit, refund-safe double-entry ledger, Consignor Portal):
- [Interactive Shopify POS Demo](https://consign.oriancy.com/app?preview=1)
- [ConsignPOS vs Circle Hand, ConsignCloud & Vintax](https://consign.oriancy.com/circle-hand-consigncloud-alternative)

## License

MIT © [Oriancy](https://consign.oriancy.com/)
