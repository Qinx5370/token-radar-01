// Token launch radar — entrypoint.
//
// Reads the sealed snapshot, scores the board with the model in
// lib/model.ts, writes board.json and data.js, copies dashboard/ and
// screenshots/ to the output directory, and writes dossier.json with
// buildDossier from vendor/makefun-board.ts. Standard library only,
// deterministic: the same snapshot always writes the same bytes.
// Input comes from --input, MAKEFUN_INPUT_DIR, or /input/snapshot.json;
// output goes to MAKEFUN_OUTPUT_DIR (or --output, or ./out).

import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { scoreBoard, type Snapshot } from "./lib/model.ts";
import { buildDossier } from "./vendor/makefun-board.ts";

function argValue(argv: string[], name: string): string | null {
  const index = argv.indexOf(name);
  if (index >= 0 && index + 1 < argv.length) return argv[index + 1];
  const prefixed = argv.find((a) => a.startsWith(name + "="));
  if (prefixed) return prefixed.slice(name.length + 1);
  return null;
}

function resolveInput(argv: string[]): string {
  const fromArg = argValue(argv, "--input");
  if (fromArg) return fromArg;
  if (process.env.MAKEFUN_SNAPSHOT) return process.env.MAKEFUN_SNAPSHOT;
  if (process.env.MAKEFUN_INPUT_DIR) {
    return join(process.env.MAKEFUN_INPUT_DIR, "snapshot.json");
  }
  const candidates = [
    "/input/snapshot.json",
    join(process.cwd(), "input", "snapshot.json"),
    join(process.cwd(), "..", "input", "snapshot.json"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return "/input/snapshot.json";
}

function resolveOutput(argv: string[]): string {
  const fromArg = argValue(argv, "--output");
  if (fromArg) return fromArg;
  if (process.env.MAKEFUN_OUTPUT_DIR) return process.env.MAKEFUN_OUTPUT_DIR;
  return join(process.cwd(), "out");
}

function scriptDir(): string {
  return dirname(fileURLToPath(import.meta.url));
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const inputPath = resolveInput(argv);
  const outDir = resolveOutput(argv);
  const rootDir = scriptDir();

  const snapshot = JSON.parse(readFileSync(inputPath, "utf-8")) as Snapshot;
  const rows = scoreBoard(snapshot);

  mkdirSync(outDir, { recursive: true });
  mkdirSync(join(outDir, "dashboard"), { recursive: true });
  mkdirSync(join(outDir, "screenshots"), { recursive: true });

  const board = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    count: rows.length,
    watchlist_covered: rows.filter((r) => r.watchlist).length,
    rows,
  };
  writeFileSync(join(outDir, "board.json"), JSON.stringify(board, null, 2) + "\n", "utf-8");

  const data = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    count: rows.length,
    rows,
  };
  const dataJs = "window.RADAR_DATA = " + JSON.stringify(data) + ";\n";
  writeFileSync(join(outDir, "data.js"), dataJs, "utf-8");

  cpSync(join(rootDir, "dashboard"), join(outDir, "dashboard"), { recursive: true });
  cpSync(join(rootDir, "screenshots"), join(outDir, "screenshots"), { recursive: true });

  if (rows.length === 0) {
    throw new Error("no pre-token protocols scored; refusing to write an empty board");
  }
  // buildDossier returns the dossier bytes (a Uint8Array of JSON text);
  // write those bytes out directly, never re-serialise them as JSON.
  const dossierBytes = await buildDossier(outDir, { text_max_bytes: 65536 });
  writeFileSync(join(outDir, "dossier.json"), dossierBytes);

  console.log(`board: ${rows.length} rows, top ${rows[0]?.name ?? "none"} ${rows[0]?.implied_value_usd ?? 0}`);
}

await main();
