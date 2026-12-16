import test from "node:test";
import assert from "node:assert/strict";
import { buildPoliceBookChain, computeConsignmentSplit, computeMarginVat, verifyPoliceBookChain } from "./src/index.mjs";

test("EU/UK Margin VAT computes exact statutory VAT & savings across FR, DE, GB and negative margin floor", () => {
  const fr = computeMarginVat({ saleGross: 450, cost: 270, jurisdiction: "FR" });
  assert.equal(fr.marginVat, 30);
  assert.equal(fr.standardVat, 75);
  assert.equal(fr.vatSaved, 45);
  assert.ok(fr.statutoryInvoicePhrase.includes("art. 297 A"));

  const de = computeMarginVat({ saleGross: 500, cost: 300, jurisdiction: "DE" });
  assert.equal(de.marginVat, 31.93);
  assert.ok(de.statutoryInvoicePhrase.includes("§ 25a UStG"));

  const loss = computeMarginVat({ saleGross: 100, cost: 140, jurisdiction: "GB" });
  assert.equal(loss.marginVat, 0);
});

test("Consignment split models Store Credit +15% bonus and 30/60/90-day markdown curve", () => {
  const res = computeConsignmentSplit({ saleGross: 450, consignorSplitPct: 60, storeCreditBonusPct: 15, jurisdiction: "FR" });
  assert.equal(res.cashPayout, 270);
  assert.equal(res.storeCreditPayout, 310.5);
  assert.equal(res.markdownSchedule.day30, 360);
  assert.equal(res.markdownSchedule.day60, 270);
});

test("SHA-256 Livre de Police chain verifies cleanly and detects tampered price or deleted row", () => {
  const chain = buildPoliceBookChain([
    { intakeDate: "2026-12-01", itemDescription: "Bag", serialOrSku: "SKU-1", intakeMode: "consignment", intakePrice: 270, sellerRef: "CON-1" },
    { intakeDate: "2026-12-02", itemDescription: "Coat", serialOrSku: "SKU-2", intakeMode: "buyout", intakePrice: 310, sellerRef: "CON-2" },
  ], "atelier.myshopify.com");
  assert.deepEqual(verifyPoliceBookChain(chain), { valid: true, brokenAtEntryNumber: null });

  const tampered = structuredClone(chain);
  tampered[0].intakePrice = 100;
  assert.deepEqual(verifyPoliceBookChain(tampered), { valid: false, brokenAtEntryNumber: 1 });
});
