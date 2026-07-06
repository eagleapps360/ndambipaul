import fs from "fs/promises";
import path from "path";
import { getMediaStorageEnv } from "@/lib/env";
import { ensureDirectory, getMediaStoragePaths } from "@/lib/media-storage/paths";

const publicHtaccess = `Options -Indexes
<FilesMatch "^\\.">
  Require all denied
</FilesMatch>
<FilesMatch "\\.(php|phtml|phar|pl|py|cgi|sh|bash|js|html)$">
  Require all denied
</FilesMatch>
<IfModule mod_headers.c>
  Header set X-Content-Type-Options "nosniff"
  Header set Cache-Control "public, max-age=31536000, immutable"
</IfModule>
`;

const privateHtaccess = `Require all denied
`;

async function writeIfMissing(target: string, contents: string, dryRun: boolean) {
  try {
    await fs.access(target);
    console.log(`KEEP ${target}`);
  } catch {
    if (dryRun) {
      console.log(`CREATE ${target}`);
      return;
    }
    await fs.writeFile(target, contents, "utf8");
    console.log(`WRITE ${target}`);
  }
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const env = getMediaStorageEnv();
  const paths = getMediaStoragePaths();
  if (paths.privateRoot.startsWith(paths.publicRoot) || paths.publicRoot.startsWith(paths.privateRoot)) {
    throw new Error("Private and public roots overlap unsafely.");
  }
  console.log(`DRIVER ${env.driver}`);
  for (const dir of [
    paths.root,
    paths.privateRoot,
    path.join(paths.privateRoot, "tributes"),
    path.join(paths.privateRoot, "gallery-submissions"),
    path.join(paths.privateRoot, "originals"),
    path.join(paths.privateRoot, "documents"),
    paths.tempRoot,
    path.join(paths.tempRoot, "uploads"),
    paths.publicRoot,
    path.join(paths.publicRoot, "images", "thumbnail"),
    path.join(paths.publicRoot, "images", "display"),
    path.join(paths.publicRoot, "images", "original"),
    path.join(paths.publicRoot, "videos"),
    path.join(paths.publicRoot, "posters"),
    path.join(paths.publicRoot, "documents"),
  ]) {
    if (dryRun) {
      console.log(`ENSURE ${dir}`);
    } else {
      await ensureDirectory(dir, dir.startsWith(paths.publicRoot) ? 0o755 : 0o700);
      console.log(`READY ${dir}`);
    }
  }

  await writeIfMissing(path.join(paths.publicRoot, ".htaccess"), publicHtaccess, dryRun);
  await writeIfMissing(path.join(paths.privateRoot, ".htaccess"), privateHtaccess, dryRun);
}

main().catch((error) => {
  console.error(`FAIL ${error instanceof Error ? error.message : "Unknown error"}`);
  process.exit(1);
});
