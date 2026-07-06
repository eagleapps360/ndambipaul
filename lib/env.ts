import fs from "fs";
import os from "os";
import path from "path";

function readEnv(key: string) {
  const value = process.env[key];
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export type EnvCategory = "application" | "supabase" | "stripe" | "captcha" | "notifications" | "uploads" | "admin";

export type EnvReport = {
  mode: "development" | "test" | "production";
  demoModeRequested: boolean;
  supabaseConfigured: boolean;
  isValid: boolean;
  missingByCategory: Partial<Record<EnvCategory, string[]>>;
  warnings: string[];
  fatalErrors: string[];
};

export type MediaStorageDriver = "namecheap-filesystem";

export type MediaStorageEnv = {
  driver: MediaStorageDriver;
  root: string;
  privateRoot: string;
  publicRoot: string;
  tempRoot: string;
  publicBaseUrl: string;
  uploadSigningSecret: string;
  previewSigningSecret: string;
  chunkSizeBytes: number;
  tempRetentionHours: number;
  demoFallback: boolean;
};

let loggedEnvironmentFailureSignature: string | null = null;

function readCsvEnv(key: string) {
  const value = readEnv(key);
  if (!value) return [];
  return value
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

export function isSupabaseConfigured() {
  return Boolean(readEnv("NEXT_PUBLIC_SUPABASE_URL") && readEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY") && readEnv("SUPABASE_SERVICE_ROLE_KEY"));
}

export function getNodeEnv() {
  if (process.env.NODE_ENV === "production") return "production";
  if (process.env.NODE_ENV === "test") return "test";
  return "development";
}

export function isProductionEnvironment() {
  return getNodeEnv() === "production";
}

export function isDemoMode() {
  const allowDemo = readEnv("ALLOW_DEMO_MODE");
  const buildPhase = process.env.NEXT_PHASE === "phase-production-build";
  return !isSupabaseConfigured() && (allowDemo === "true" || process.env.NODE_ENV !== "production" || buildPhase);
}

export function isExplicitDemoModeEnabled() {
  return readEnv("ALLOW_DEMO_MODE") === "true";
}

export function requireEnv(key: string) {
  const value = readEnv(key);
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

export function getSupabaseEnv() {
  return {
    url: requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    anonKey: requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    serviceRoleKey: requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
  };
}

export function getAdminEmailAllowlist() {
  return readCsvEnv("ADMIN_EMAIL_ALLOWLIST");
}

export function hasAdminEmailAllowlistConfigured() {
  return getAdminEmailAllowlist().length > 0;
}

export function isAdminEmailAllowed(email: string) {
  const candidate = email.trim().toLowerCase();
  const allowlist = getAdminEmailAllowlist();
  if (!candidate) {
    return false;
  }
  if (allowlist.length === 0) {
    return true;
  }
  return allowlist.includes(candidate);
}

function parseNumberEnv(key: string, fallback: number) {
  const raw = readEnv(key);
  if (!raw) {
    return fallback;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const uploadLimits = {
  imageMb: parseNumberEnv("MAX_IMAGE_UPLOAD_MB", 20),
  videoMb: parseNumberEnv("MAX_VIDEO_UPLOAD_MB", 500),
  documentMb: parseNumberEnv("MAX_DOCUMENT_UPLOAD_MB", 30),
  filesPerSubmission: parseNumberEnv("MAX_FILES_PER_SUBMISSION", 8),
  chunkSizeMb: parseNumberEnv("MEDIA_CHUNK_SIZE_MB", 5),
};

export function getAppUrl() {
  return readEnv("NEXT_PUBLIC_SITE_URL") || "http://localhost:3000";
}

export function getBurialLivestreamEnv() {
  return {
    watchUrl: readEnv("NEXT_PUBLIC_BURIAL_LIVESTREAM_URL") || null,
    embedUrl: readEnv("NEXT_PUBLIC_BURIAL_LIVESTREAM_EMBED_URL") || null,
    backupUrl: readEnv("NEXT_PUBLIC_BURIAL_LIVESTREAM_BACKUP_URL") || null,
  };
}

function addMissing(report: EnvReport, category: EnvCategory, key: string) {
  report.missingByCategory[category] = [...(report.missingByCategory[category] || []), key];
}

function validateUrlCandidate(value: string | undefined) {
  if (!value) return false;
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

function getDemoMediaRoots() {
  const base = path.join(os.tmpdir(), "ndambi-media-demo");
  return {
    root: base,
    privateRoot: path.join(base, "private"),
    publicRoot: path.join(base, "public"),
    tempRoot: path.join(base, "tmp"),
  };
}

let cachedMediaStorageEnv: MediaStorageEnv | null = null;

export function getMediaStorageEnv(): MediaStorageEnv {
  if (cachedMediaStorageEnv) {
    return cachedMediaStorageEnv;
  }

  const driver = (readEnv("MEDIA_STORAGE_DRIVER") || "namecheap-filesystem") as MediaStorageDriver;
  const demoFallback = isExplicitDemoModeEnabled() || process.env.NEXT_PHASE === "phase-production-build";
  const defaultRoots = demoFallback ? getDemoMediaRoots() : null;
  const root = readEnv("MEDIA_STORAGE_ROOT") || defaultRoots?.root;
  const privateRoot = readEnv("MEDIA_PRIVATE_ROOT") || defaultRoots?.privateRoot;
  const publicRoot = readEnv("MEDIA_PUBLIC_ROOT") || defaultRoots?.publicRoot;
  const tempRoot = readEnv("MEDIA_TEMP_ROOT") || defaultRoots?.tempRoot;
  const publicBaseUrl = readEnv("NEXT_PUBLIC_MEDIA_BASE_URL") || `${getAppUrl().replace(/\/$/, "")}/media`;
  const uploadSigningSecret = readEnv("MEDIA_UPLOAD_SIGNING_SECRET") || (demoFallback ? "demo-upload-signing-secret" : "");
  const previewSigningSecret = readEnv("MEDIA_PREVIEW_SIGNING_SECRET") || (demoFallback ? "demo-preview-signing-secret" : "");

  if (!root || !privateRoot || !publicRoot || !tempRoot) {
    throw new Error("Media storage is not configured. Set MEDIA_STORAGE_ROOT, MEDIA_PRIVATE_ROOT, MEDIA_PUBLIC_ROOT, and MEDIA_TEMP_ROOT.");
  }

  cachedMediaStorageEnv = {
    driver,
    root,
    privateRoot,
    publicRoot,
    tempRoot,
    publicBaseUrl,
    uploadSigningSecret,
    previewSigningSecret,
    chunkSizeBytes: uploadLimits.chunkSizeMb * 1024 * 1024,
    tempRetentionHours: parseNumberEnv("MEDIA_TEMP_RETENTION_HOURS", 24),
    demoFallback,
  };

  return cachedMediaStorageEnv;
}

function canWriteDirectory(target: string) {
  try {
    fs.accessSync(target, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export function getEnvironmentReport(): EnvReport {
  const mode = getNodeEnv();
  const productionBuildPhase = process.env.NEXT_PHASE === "phase-production-build";
  const demoModeRequested = readEnv("ALLOW_DEMO_MODE") === "true";
  const report: EnvReport = {
    mode,
    demoModeRequested,
    supabaseConfigured: isSupabaseConfigured(),
    isValid: true,
    missingByCategory: {},
    warnings: [],
    fatalErrors: [],
  };

  const siteUrl = readEnv("NEXT_PUBLIC_SITE_URL");
  if (!siteUrl) {
    addMissing(report, "application", "NEXT_PUBLIC_SITE_URL");
  } else if (!validateUrlCandidate(siteUrl)) {
    report.fatalErrors.push("Application: NEXT_PUBLIC_SITE_URL must be a valid URL.");
  }

  if (!readEnv("ALLOW_DEMO_MODE")) {
    addMissing(report, "application", "ALLOW_DEMO_MODE");
  }

  const supabaseKeys = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"] as const;
  for (const key of supabaseKeys) {
    if (!readEnv(key)) {
      addMissing(report, "supabase", key);
    }
  }

  if (!readEnv("ADMIN_EMAIL_ALLOWLIST")) {
    report.warnings.push("Admin: ADMIN_EMAIL_ALLOWLIST is not configured; administrator access will rely on active database-backed admin records only.");
  }

  const stripeKeys = ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_DONATION_CURRENCY"] as const;
  const stripeConfiguredCount = stripeKeys.filter((key) => Boolean(readEnv(key))).length;
  if (stripeConfiguredCount > 0 && stripeConfiguredCount < stripeKeys.length) {
    stripeKeys.forEach((key) => {
      if (!readEnv(key)) addMissing(report, "stripe", key);
    });
    report.warnings.push("Stripe: partial configuration detected; card donations and webhook verification are not fully ready.");
  }

  const captchaSiteKey = readEnv("NEXT_PUBLIC_CAPTCHA_SITE_KEY");
  const captchaSecretKey = readEnv("CAPTCHA_SECRET_KEY");
  const allowCaptchaBypass = readEnv("ALLOW_CAPTCHA_BYPASS");
  if (captchaSiteKey || captchaSecretKey) {
    if (!captchaSiteKey) addMissing(report, "captcha", "NEXT_PUBLIC_CAPTCHA_SITE_KEY");
    if (!captchaSecretKey) addMissing(report, "captcha", "CAPTCHA_SECRET_KEY");
  }
  if (!readEnv("ALLOW_CAPTCHA_BYPASS")) {
    addMissing(report, "captcha", "ALLOW_CAPTCHA_BYPASS");
  }

  const uploadKeys = [
    "MEDIA_STORAGE_DRIVER",
    "MEDIA_STORAGE_ROOT",
    "MEDIA_PRIVATE_ROOT",
    "MEDIA_PUBLIC_ROOT",
    "MEDIA_TEMP_ROOT",
    "NEXT_PUBLIC_MEDIA_BASE_URL",
    "MEDIA_UPLOAD_SIGNING_SECRET",
    "MEDIA_PREVIEW_SIGNING_SECRET",
    "MEDIA_CHUNK_SIZE_MB",
    "MAX_IMAGE_UPLOAD_MB",
    "MAX_VIDEO_UPLOAD_MB",
    "MAX_DOCUMENT_UPLOAD_MB",
    "MAX_FILES_PER_SUBMISSION",
    "MEDIA_TEMP_RETENTION_HOURS",
  ] as const;
  for (const key of uploadKeys) {
    if (!readEnv(key) && !(demoModeRequested && key.startsWith("MEDIA_"))) {
      addMissing(report, "uploads", key);
    }
  }

  if (mode === "production" && !productionBuildPhase) {
    if (demoModeRequested) {
      report.fatalErrors.push("Application: ALLOW_DEMO_MODE must be false in production.");
    }
    if (!report.supabaseConfigured) {
      report.fatalErrors.push("Supabase: production requires NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY.");
    }
    if (allowCaptchaBypass === "true") {
      report.fatalErrors.push("CAPTCHA: ALLOW_CAPTCHA_BYPASS must be false in production.");
    }
  } else if (mode !== "production" && !report.supabaseConfigured && !demoModeRequested) {
    report.fatalErrors.push("Supabase: either configure Supabase or set ALLOW_DEMO_MODE=true for local/demo usage.");
  }

  try {
    const mediaEnv = getMediaStorageEnv();
    if (!validateUrlCandidate(mediaEnv.publicBaseUrl)) {
      report.fatalErrors.push("Uploads: NEXT_PUBLIC_MEDIA_BASE_URL must be a valid URL.");
    }
    if (!mediaEnv.uploadSigningSecret) {
      report.fatalErrors.push("Uploads: MEDIA_UPLOAD_SIGNING_SECRET is required.");
    }
    if (!mediaEnv.previewSigningSecret) {
      report.fatalErrors.push("Uploads: MEDIA_PREVIEW_SIGNING_SECRET is required.");
    }
    if (!productionBuildPhase) {
      for (const dir of [mediaEnv.root, mediaEnv.privateRoot, mediaEnv.publicRoot, mediaEnv.tempRoot]) {
        if (!fs.existsSync(dir)) {
          report.fatalErrors.push(`Uploads: required storage path is missing: ${dir}`);
          continue;
        }
      }
      for (const dir of [mediaEnv.privateRoot, mediaEnv.publicRoot, mediaEnv.tempRoot]) {
        if (fs.existsSync(dir) && !canWriteDirectory(dir)) {
          report.fatalErrors.push(`Uploads: storage path is not writable: ${dir}`);
        }
      }
    }
  } catch (error) {
    report.fatalErrors.push(error instanceof Error ? error.message : "Uploads: media storage configuration is invalid.");
  }

  if (!captchaSiteKey && !captchaSecretKey) {
    report.warnings.push("CAPTCHA: no site key/secret configured; public submissions rely on honeypot and validation only.");
  }
  if (stripeConfiguredCount === 0) {
    report.warnings.push("Stripe: no Stripe keys configured; card donations remain unavailable.");
  }

  report.isValid = report.fatalErrors.length === 0;
  return report;
}

export function toSafeEnvironmentIssueCodes(report: EnvReport) {
  const issues = new Set<string>();
  for (const message of report.fatalErrors) {
    if (message.startsWith("Application:")) issues.add("application-invalid");
    else if (message.startsWith("Supabase:")) issues.add("supabase-unconfigured");
    else if (message.startsWith("CAPTCHA:")) issues.add("captcha-invalid");
    else if (message.startsWith("Uploads:")) issues.add("media-storage-invalid");
    else issues.add("configuration-invalid");
  }
  return [...issues];
}

export function isStorageConfiguredForRuntime() {
  try {
    const mediaEnv = getMediaStorageEnv();
    return Boolean(mediaEnv.publicBaseUrl && mediaEnv.uploadSigningSecret && mediaEnv.previewSigningSecret);
  } catch {
    return false;
  }
}

export function logEnvironmentFailuresOnce(report: EnvReport) {
  if (report.isValid) {
    return;
  }
  const signature = report.fatalErrors.join("|");
  if (signature && signature === loggedEnvironmentFailureSignature) {
    return;
  }
  loggedEnvironmentFailureSignature = signature;
  console.error("Environment validation failed:", report.fatalErrors.join(" "));
}

export function assertEnvironmentReady() {
  const report = getEnvironmentReport();
  if (!report.isValid) {
    logEnvironmentFailuresOnce(report);
    throw new Error(report.fatalErrors.join(" "));
  }
  return report;
}
