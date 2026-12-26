#!/usr/bin/env node
/**
 * Nitro bundles @electric-sql/pglite into the server output, but the WASM
 * runtime still loads pglite.data / pglite.wasm / initdb.wasm next to that
 * bundle. Copy those files after `vite build` so production preview can host
 * rooms when DATABASE_URL is unset.
 */
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = join(root, "node_modules/@electric-sql/pglite/dist");
// Vercel preset output, or the standalone Node server output (.output) used on Render.
const targetDir = [
  join(root, ".vercel/output/functions/__server.func/_libs"),
  join(root, ".output/server/_libs"),
].find((dir) => existsSync(dir));
const files = ["pglite.data", "pglite.wasm", "initdb.wasm"];

if (!targetDir) {
  console.log("[pglite] no server bundle — skipping asset copy.");
  process.exit(0);
}

mkdirSync(targetDir, { recursive: true });
for (const file of files) {
  const from = join(sourceDir, file);
  if (!existsSync(from)) {
    console.error(`[pglite] missing ${from}`);
    process.exit(1);
  }
  copyFileSync(from, join(targetDir, file));
}
console.log("[pglite] copied runtime assets into the server bundle.");
