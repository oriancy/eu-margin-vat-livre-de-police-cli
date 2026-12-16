#!/usr/bin/env node
import fs from "node:fs";
import { buildPoliceBookChain, computeConsignmentSplit, computeMarginVat, verifyPoliceBookChain } from "../src/index.mjs";

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) args[k] = true;
      else {
        args[k] = next;
        i += 1;
      }
    } else {
      args._.push(a);
    }
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const cmd = args._[0] || "help";

if (cmd === "vat") {
  const out = computeMarginVat({
    saleGross: Number(args.sale ?? 450),
    cost: Number(args.cost ?? 270),
    jurisdiction: String(args.jurisdiction || "FR"),
  });
  console.log(JSON.stringify(out, null, 2));
} else if (cmd === "split") {
  const out = computeConsignmentSplit({
    saleGross: Number(args.sale ?? 450),
    consignorSplitPct: Number(args.split ?? 60),
    storeCreditBonusPct: Number(args.bonus ?? 15),
    jurisdiction: String(args.jurisdiction || "FR"),
  });
  console.log(JSON.stringify(out, null, 2));
} else if (cmd === "police-book") {
  if (args.verify) {
    const chain = JSON.parse(fs.readFileSync(args.verify, "utf8"));
    const res = verifyPoliceBookChain(chain);
    console.log(JSON.stringify({ file: args.verify, entries: chain.length, ...res }, null, 2));
    process.exit(res.valid ? 0 : 2);
  }
  const input = JSON.parse(fs.readFileSync(args.input, "utf8"));
  const chain = buildPoliceBookChain(input, String(args.shop || "boutique.example"));
  console.log(JSON.stringify(chain, null, 2));
} else {
  console.log(`eu-margin-vat-livre-de-police-cli v1.0.0 (MIT)
Commands:
  margin-vat-cli vat --sale 450 --cost 270 --jurisdiction FR
  margin-vat-cli split --sale 450 --split 60 --bonus 15 --jurisdiction DE
  margin-vat-cli police-book --input examples/sample-intake.json --shop atelier.myshopify.com
  margin-vat-cli police-book --verify <chain.json>

Web Calculator: https://consign.oriancy.com/margin-vat-calculator`);
}
