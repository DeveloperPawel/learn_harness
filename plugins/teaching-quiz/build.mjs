import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, "dist");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

await build({
  entryPoints: [join(root, "main.js")],
  bundle: true,
  format: "esm",
  platform: "browser",
  outfile: join(dist, "main.js"),
  splitting: false,
  logLevel: "info",
  absWorkingDir: root,
});

for (const file of ["manifest.json", "backend.cjs", "styles.css", "drills.cjs"]) {
  cpSync(join(root, file), join(dist, file));
}
