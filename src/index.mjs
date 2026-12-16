import crypto from "node:crypto";

export const GENESIS_HASH = "0".repeat(64);

export const TAX_JURISDICTIONS = Object.freeze({
  FR: { code: "FR", currency: "EUR", rate: 20, phrase: "Régime particulier – Biens d'occasion (TVA sur la marge, art. 297 A du CGI)", register: "Livre de Police (Art. 321-7 Code Pénal)" },
  DE: { code: "DE", currency: "EUR", rate: 19, phrase: "Gebrauchtgegenstände / Sonderregelung – Differenzbesteuerung nach § 25a UStG", register: "Ankaufsbuch (§ 25a Abs. 6 UStG)" },
  GB: { code: "GB", currency: "GBP", rate: 20, phrase: "Second-hand goods – VAT Margin Scheme (VAT not shown separately)", register: "HMRC VAT Margin Scheme Stock Book" },
  NL: { code: "NL", currency: "EUR", rate: 21, phrase: "Bijzondere regeling – gebruikte goederen (Margeregeling)", register: "Inkoopverklaring & Margeregeling Register" },
  BE: { code: "BE", currency: "EUR", rate: 21, phrase: "Régime particulier – Biens d'occasion (Art. 58 §4 Code TVA)", register: "Registre des Achats Biens d'Occasion" },
  ES: { code: "ES", currency: "EUR", rate: 21, phrase: "Régimen especial de bienes usados (REBU – Art. 135-139 Ley 37/1992)", register: "Libro Registro REBU" },
  IT: { code: "IT", currency: "EUR", rate: 22, phrase: "Regime del margine – beni usati (Art. 36 D.L. 41/1995)", register: "Registro del Margine" },
  AT: { code: "AT", currency: "EUR", rate: 20, phrase: "Differenzbesteuerung gemäß § 24 UStG", register: "Differenzbesteuerungs-Aufzeichnungen (§ 24 UStG)" },
  US: { code: "US", currency: "USD", rate: 0, phrase: "Consignment / Secondhand Resale (Sales Tax per State Nexus · IRS 1099-NEC >= $600)", register: "Secondhand Dealer Intake Log & IRS 1099 Ledger" },
});

export function r2(v) {
  return Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;
}

export function computeMarginVat({ saleGross, cost, jurisdiction = "FR" }) {
  const rule = TAX_JURISDICTIONS[String(jurisdiction || "FR").toUpperCase()] ?? TAX_JURISDICTIONS.FR;
  const sale = Math.max(0, Number(saleGross) || 0);
  const acq = Math.max(0, Number(cost) || 0);
  const grossMargin = r2(sale - acq);
  const taxableMargin = Math.max(0, grossMargin);
  const marginVat = rule.rate > 0 ? r2((taxableMargin * rule.rate) / (100 + rule.rate)) : 0;
  const standardVat = rule.rate > 0 ? r2((sale * rule.rate) / (100 + rule.rate)) : 0;
  const vatSaved = r2(Math.max(0, standardVat - marginVat));
  const netStoreProfit = r2(grossMargin - marginVat);
  return {
    jurisdiction: rule.code,
    currency: rule.currency,
    vatRatePct: rule.rate,
    saleGross: r2(sale),
    acquisitionOrConsignorCost: r2(acq),
    grossMargin,
    marginVat,
    standardVat,
    vatSaved,
    netStoreProfit,
    statutoryInvoicePhrase: rule.phrase,
    mandatoryRegister: rule.register,
  };
}

export function computeConsignmentSplit({ saleGross, consignorSplitPct = 60, storeCreditBonusPct = 15, jurisdiction = "FR", day30DiscountPct = 20, day60DiscountPct = 40 }) {
  const sale = Math.max(0, Number(saleGross) || 0);
  const cashPayout = r2((sale * Math.min(100, Math.max(0, Number(consignorSplitPct)))) / 100);
  const storeCreditPayout = r2(cashPayout * (1 + Math.max(0, Number(storeCreditBonusPct)) / 100));
  const vat = computeMarginVat({ saleGross: sale, cost: cashPayout, jurisdiction });
  return {
    ...vat,
    consignorSplitPct: Number(consignorSplitPct),
    cashPayout,
    storeCreditBonusPct: Number(storeCreditBonusPct),
    storeCreditPayout,
    cashRetainedWithStoreCredit: cashPayout,
    markdownSchedule: {
      day0: r2(sale),
      day30: r2(sale * (1 - day30DiscountPct / 100)),
      day60: r2(sale * (1 - day60DiscountPct / 100)),
      day90Action: "EXPIRE_FOR_RETURN",
    },
  };
}

export function computePoliceBookHash({ shopDomain, entryNumber, intakeDate, itemDescription, serialOrSku, intakeMode, intakePrice, sellerRef, prevHash }) {
  const canonical = [
    String(shopDomain).toLowerCase(),
    String(entryNumber),
    String(intakeDate),
    String(itemDescription).trim(),
    String(serialOrSku).trim(),
    String(intakeMode),
    Number(intakePrice).toFixed(2),
    String(sellerRef).trim(),
    String(prevHash),
  ].join("|");
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

export function buildPoliceBookChain(items, shopDomain = "boutique.example") {
  let prevHash = GENESIS_HASH;
  return items.map((item, idx) => {
    const row = {
      shopDomain,
      entryNumber: idx + 1,
      intakeDate: item.intakeDate,
      itemDescription: item.itemDescription,
      serialOrSku: item.serialOrSku,
      intakeMode: item.intakeMode || "consignment",
      intakePrice: r2(item.intakePrice),
      sellerRef: item.sellerRef,
      prevHash,
    };
    const entryHash = computePoliceBookHash(row);
    prevHash = entryHash;
    return { ...row, entryHash };
  });
}

export function verifyPoliceBookChain(chain) {
  let expectedPrev = GENESIS_HASH;
  let expectedNum = 1;
  for (const row of chain) {
    if (row.entryNumber !== expectedNum || row.prevHash !== expectedPrev) {
      return { valid: false, brokenAtEntryNumber: row.entryNumber };
    }
    const recomputed = computePoliceBookHash(row);
    if (recomputed !== row.entryHash) {
      return { valid: false, brokenAtEntryNumber: row.entryNumber };
    }
    expectedPrev = row.entryHash;
    expectedNum += 1;
  }
  return { valid: true, brokenAtEntryNumber: null };
}
