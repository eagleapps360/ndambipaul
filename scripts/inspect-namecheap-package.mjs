import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const root = process.cwd();
const zipPath = path.join(root, "ndambi-namecheap-app-root.zip");

if (!existsSync(zipPath)) {
  throw new Error("Missing ndambi-namecheap-app-root.zip. Run npm run package:namecheap first.");
}

const requiredPrefixes = [
  "server.js",
  "package.json",
  ".next/",
  "node_modules/",
  "public/",
  "media-storage/",
  ".env.production.example",
  "DEPLOY-NAMECHEAP.md",
  "DEPLOYMENT-MANIFEST.txt",
];

const inspection = execFileSync(
  "python3",
  [
    "-c",
    `
import hashlib, json, zipfile
with zipfile.ZipFile(${JSON.stringify(zipPath)}) as zf:
    names = zf.namelist()
    payload = {
        "entries": len(names),
        "sampleEntries": names[:40],
        "requiredPresent": {prefix: any(name == prefix or name.startswith(prefix) for name in names) for prefix in ${JSON.stringify(requiredPrefixes)}},
        "sha256": hashlib.sha256(open(${JSON.stringify(zipPath)}, "rb").read()).hexdigest(),
    }
    print(json.dumps(payload))
    `.trim(),
  ],
  { encoding: "utf8" },
);

const result = JSON.parse(inspection);
const missing = requiredPrefixes.filter((prefix) => !result.requiredPresent[prefix]);
if (missing.length > 0) {
  throw new Error(`Archive is missing required entries: ${missing.join(", ")}`);
}

const size = statSync(zipPath).size;

console.log(JSON.stringify({ zipPath, sizeBytes: size, sha256: result.sha256, entryCount: result.entries, sampleEntries: result.sampleEntries }, null, 2));
