const fs = require("fs");
const path = require("path");
const { startServer } = require("next/dist/server/lib/start-server");

const buildIdPath = path.join(__dirname, ".next", "BUILD_ID");
const requiredServerFilesPath = path.join(__dirname, ".next", "required-server-files.json");
const port = Number.parseInt(process.env.PORT || "", 10);
const hostname = process.env.APP_BIND_HOST || "0.0.0.0";

if (!fs.existsSync(buildIdPath)) {
  console.error("Missing production build output at .next/BUILD_ID.");
  console.error("Run the production build before starting the application.");
  process.exit(1);
}

if (!fs.existsSync(requiredServerFilesPath)) {
  console.error("Missing required server file manifest at .next/required-server-files.json.");
  process.exit(1);
}

if (!Number.isFinite(port) || port <= 0) {
  console.error("PORT must be provided by the hosting environment as a positive integer.");
  process.exit(1);
}

const requiredServerFiles = JSON.parse(fs.readFileSync(requiredServerFilesPath, "utf8"));
const nextConfig = requiredServerFiles.config;
let keepAliveTimeout = Number.parseInt(process.env.KEEP_ALIVE_TIMEOUT || "", 10);

process.env.NODE_ENV = "production";
process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(nextConfig);

process.on("uncaughtException", (error) => {
  console.error("Uncaught startup/runtime exception", error);
});

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled promise rejection", reason);
});

if (!Number.isFinite(keepAliveTimeout) || keepAliveTimeout < 0) {
  keepAliveTimeout = undefined;
}

startServer({
  dir: __dirname,
  isDev: false,
  config: nextConfig,
  hostname,
  port,
  allowRetry: false,
  keepAliveTimeout,
})
  .then(() => {
    console.log(`Memorial app listening on http://${hostname}:${port}`);
  })
  .catch((error) => {
    console.error("Failed to start the production Next.js server", error);
    process.exit(1);
  });
