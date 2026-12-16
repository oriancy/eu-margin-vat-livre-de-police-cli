#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, "..");
const BIN = path.join(REPO, "rust/margin-vat-rs/target/release/margin-vat-cli");
const NODE_CLI = path.join(REPO, "bin/cli.mjs");

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "margin-vat-bench-"));
const items500 = Array.from({ length: 500 }, (_, i) => ({
  intakeDate: "2026-12-16",
  itemDescription: `Vintage Leather Jacket #${i}`,
  serialOrSku: `SKU-${10000 + i}`,
  intakeMode: i % 2 === 0 ? "consignment" : "buyout",
  intakePrice: 120 + (i % 400),
  sellerRef: `CON-${i}`,
}));
const intakeFile = path.join(tmpDir, "intake-500.json");
fs.writeFileSync(intakeFile, JSON.stringify(items500));

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed: ${r.stderr}`);
  return r.stdout.trim();
}

const cases = [
  ["vat", "--sale", "450", "--cost", "270", "--jurisdiction", "FR"],
  ["vat", "--sale", "500", "--cost", "300", "--jurisdiction", "DE"],
  ["vat", "--sale", "100", "--cost", "140", "--jurisdiction", "GB"],
  ["split", "--sale", "450", "--split", "60", "--bonus", "15", "--jurisdiction", "FR"],
  ["police-book", "--input", intakeFile, "--shop", "atelier.myshopify.com"],
];

let exact = 0;
let chainFile = path.join(tmpDir, "chain-500.json");
for (const args of cases) {
  const nOut = JSON.parse(run("node", [NODE_CLI, ...args]));
  const rOut = JSON.parse(run(BIN, args));
  if (JSON.stringify(nOut) !== JSON.stringify(rOut)) {
    console.error("PARITY MISMATCH:", args);
    process.exit(1);
  }
  if (args[0] === "police-book") fs.writeFileSync(chainFile, JSON.stringify(rOut));
  exact++;
}
// Verify chain parity
const vN = JSON.parse(run("node", [NODE_CLI, "police-book", "--verify", chainFile]));
const vR = JSON.parse(run(BIN, ["police-book", "--verify", chainFile]));
if (JSON.stringify(vN) !== JSON.stringify(vR)) {
  console.error("VERIFY MISMATCH:", vN, vR);
  process.exit(1);
}
exact++;

function bench(cmd, args, runs = 5) {
  const times = [];
  let maxRss = 0;
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    const r = spawnSync("/usr/bin/time", ["-l", cmd, ...args], { stdio: ["ignore", "ignore", "pipe"], encoding: "utf8" });
    const dt = performance.now() - t0;
    if (r.status !== 0) throw new Error(r.stderr);
    times.push(dt);
    const m = /(\d+)\s+maximum resident set size/i.exec(r.stderr || "");
    if (m) maxRss = Math.max(maxRss, Number(m[1]));
  }
  times.sort((a, b) => a - b);
  return { p50Ms: Number(times[2].toFixed(2)), peakRssMb: Number((maxRss / 1048576).toFixed(2)) };
}

const vatNode = bench("node", [NODE_CLI, "vat", "--sale", "450", "--cost", "270", "--jurisdiction", "FR"]);
const vatRust = bench(BIN, ["vat", "--sale", "450", "--cost", "270", "--jurisdiction", "FR"]);
const chainNode = bench("node", [NODE_CLI, "police-book", "--verify", chainFile]);
const chainRust = bench(BIN, ["police-book", "--verify", chainFile]);

fs.rmSync(tmpDir, { recursive: true, force: true });

const rep = {
  generatedAt: new Date().toISOString(),
  parity: `${exact}/${cases.length + 1} exact (incl. 500-entry SHA-256 chain)`,
  binarySizeMb: Number((fs.statSync(BIN).size / 1048576).toFixed(2)),
  vatCli: {
    node: vatNode,
    rust: vatRust,
    speedupX: Number((vatNode.p50Ms / vatRust.p50Ms).toFixed(2)),
    rssReductionPct: Number((((vatNode.peakRssMb - vatRust.peakRssMb) / vatNode.peakRssMb) * 100).toFixed(1)),
  },
  policeBookVerify500: {
    node: chainNode,
    rust: chainRust,
    speedupX: Number((chainNode.p50Ms / chainRust.p50Ms).toFixed(2)),
    rssReductionPct: Number((((chainNode.peakRssMb - chainRust.peakRssMb) / chainNode.peakRssMb) * 100).toFixed(1)),
  },
};
fs.writeFileSync(path.join(__dirname, "benchmark-before-after.json"), JSON.stringify(rep, null, 2) + "\n");
console.log(JSON.stringify(rep, null, 2));
