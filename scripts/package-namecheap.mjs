import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

const root = process.cwd();
const distRoot = path.join(root, "dist");
const stageRoot = path.join(distRoot, "namecheap-app-root");
const zipPath = path.join(root, "ndambi-namecheap-app-root.zip");
const includePaths = [
  ".next",
  "public",
  "media-storage",
  "supabase/migrations",
  "server.js",
  "package.json",
  "package-lock.json",
  "next.config.mjs",
  ".env.production.example",
  "DEPLOY-NAMECHEAP.md",
  "DEPLOYMENT-MANIFEST.txt",
];

function ensureExists(relativePath) {
  if (!existsSync(path.join(root, relativePath))) {
    throw new Error(`Required packaging path is missing: ${relativePath}`);
  }
}

rmSync(stageRoot, { recursive: true, force: true });
mkdirSync(stageRoot, { recursive: true });

for (const relativePath of includePaths) {
  ensureExists(relativePath);
  cpSync(path.join(root, relativePath), path.join(stageRoot, relativePath), { recursive: true });
}

if (!existsSync(path.join(root, "DEPLOYMENT-MANIFEST.txt"))) {
  writeFileSync(path.join(root, "DEPLOYMENT-MANIFEST.txt"), "Pending post-package verification.\n");
}

execFileSync("npm", ["ci", "--omit=dev"], {
  cwd: stageRoot,
  stdio: "inherit",
});

for (const relativePath of [".next/cache", ".next/types", ".next/diagnostics", ".next/trace-build", ".next/standalone", ".next/dev", ".next/turbopack"]) {
  rmSync(path.join(stageRoot, relativePath), { recursive: true, force: true });
}

rmSync(zipPath, { force: true });
execFileSync(
  "python3",
  [
    "-c",
    `
import os, zipfile
root = ${JSON.stringify(stageRoot)}
out = ${JSON.stringify(zipPath)}
with zipfile.ZipFile(out, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6, allowZip64=True) as zf:
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames.sort()
        filenames.sort()
        rel_dir = os.path.relpath(dirpath, root)
        if rel_dir != '.':
            zf.write(dirpath, rel_dir)
        for name in filenames:
            full = os.path.join(dirpath, name)
            rel = os.path.relpath(full, root)
            zf.write(full, rel)
print(out)
    `.trim(),
  ],
  { stdio: "inherit" },
);
