import { getMediaStorage } from "@/lib/media-storage";

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const result = await getMediaStorage().deleteTemporaryMedia({ dryRun });
  console.log(`${dryRun ? "DRY-RUN" : "DONE"} deleted=${result.deleted.length} kept=${result.kept.length}`);
}

main().catch((error) => {
  console.error(`FAIL ${error instanceof Error ? error.message : "Unknown error"}`);
  process.exit(1);
});
