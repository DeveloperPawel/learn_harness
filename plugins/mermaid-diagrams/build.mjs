import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, "dist");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

await build({
  entryPoints: [join(root, "src/main.js")],
  bundle: true,
  format: "esm",
  platform: "browser",
  outfile: join(dist, "main.js"),
  splitting: false,
  logLevel: "info",
});

cpSync(join(root, "manifest.json"), join(dist, "manifest.json"));
cpSync(join(root, "backend.cjs"), join(dist, "backend.cjs"));
cpSync(join(root, "styles.css"), join(dist, "styles.css"));
