import fs from "fs/promises";
import path from "path";
import { getMediaStorageEnv } from "@/lib/env";
import { ensureDirectory, getMediaStoragePaths, resolvePublicPath, resolveTempPath } from "@/lib/media-storage/paths";

type Result = { status: "PASS" | "FAIL" | "WARN"; message: string };

async function canWrite(target: string) {
  try {
    const probe = path.join(target, `.probe-${Date.now()}.txt`);
    await fs.writeFile(probe, "probe", "utf8");
    await fs.rm(probe, { force: true });
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const results: Result[] = [];
  const env = getMediaStorageEnv();
  const paths = getMediaStoragePaths();
  await ensureDirectory(paths.privateRoot, 0o700);
  await ensureDirectory(paths.publicRoot, 0o755);
  await ensureDirectory(paths.tempRoot, 0o700);

  for (const dir of [paths.root, paths.privateRoot, paths.publicRoot, paths.tempRoot]) {
    try {
      await fs.access(dir);
      results.push({ status: "PASS", message: `${path.basename(dir)} exists.` });
    } catch {
      results.push({ status: "FAIL", message: `${path.basename(dir)} is missing.` });
    }
  }

  results.push({
    status: (await canWrite(paths.privateRoot)) ? "PASS" : "FAIL",
    message: "Private storage write check completed.",
  });
  results.push({
    status: (await canWrite(paths.tempRoot)) ? "PASS" : "FAIL",
    message: "Temporary storage write check completed.",
  });
  results.push({
    status: (await canWrite(paths.publicRoot)) ? "PASS" : "FAIL",
    message: "Public storage write check completed.",
  });

  const publicProbe = "verification/probe.txt";
  await ensureDirectory(path.dirname(resolvePublicPath(publicProbe)), 0o755);
  await fs.writeFile(resolvePublicPath(publicProbe), "public probe", "utf8");
  const publicResponse = await fetch(`${env.publicBaseUrl.replace(/\/$/, "")}/${publicProbe}`);
  results.push({
    status: publicResponse.ok ? "PASS" : "WARN",
    message: `Public base URL probe returned ${publicResponse.status}.`,
  });
  await fs.rm(resolvePublicPath(publicProbe), { force: true });

  const privateProbe = resolveTempPath("private-probe.txt");
  await fs.writeFile(privateProbe, "private probe", "utf8");
  results.push({
    status: "PASS",
    message: "Private probe written locally. Confirm it is not under a document root.",
  });
  await fs.rm(privateProbe, { force: true });

  results.forEach((result) => {
    console.log(`${result.status} ${result.message}`);
  });

  if (results.some((result) => result.status === "FAIL")) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(`FAIL ${error instanceof Error ? error.message : "Unknown error"}`);
  process.exit(1);
});
