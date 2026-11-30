#!/usr/bin/env node
// Writes compass/moments.json from the moments the agent found by searching the index.
// Usage: node write-moments.mjs --input <candidates.json> [--project <dir>]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { buildManifest, keepThumbnails, MANIFEST_PATH } from "./lib/moments.mjs";

function argValue(argv, name) {
  const at = argv.indexOf(name);
  return at === -1 ? undefined : argv[at + 1];
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function main(argv) {
  const input = argValue(argv, "--input");
  if (!input) {
    process.stderr.write("Usage: write-moments.mjs --input <candidates.json> [--project <dir>]\n");
    return 2;
  }
  const projectDir = resolve(argValue(argv, "--project") ?? process.cwd());
  const manifestPath = join(projectDir, MANIFEST_PATH);
  const previous = existsSync(manifestPath) ? readJson(manifestPath) : null;
  const manifest = keepThumbnails(buildManifest(readJson(input)), previous, projectDir);

  mkdirSync(dirname(manifestPath), { recursive: true });
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  process.stdout.write(
    `${JSON.stringify({
      ok: true,
      path: MANIFEST_PATH,
      moments: manifest.moments.length,
      shortlist: manifest.moments.filter((moment) => moment.shortlist).length,
    })}\n`,
  );
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (err) {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
}
