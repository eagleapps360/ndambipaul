import { unstable_cache } from "next/cache";
import { demoLivestreams } from "@/lib/demo-content";
import { getBurialLivestreamEnv, getNodeEnv, isExplicitDemoModeEnabled, isSupabaseConfigured } from "@/lib/env";
import { funeralEvents } from "@/lib/events";
import { createPublicSupabaseClient } from "@/lib/supabase";

export type BurialLivestreamSource = "environment" | "database" | "demo" | "unconfigured";
export type BurialLivestreamState = "scheduled" | "live" | "ended" | "cancelled";

type BurialLivestreamRow = {
  id: string;
  slug: string;
  title: string;
  event_slug?: string | null;
  status: string;
  platform?: string | null;
  embed_url?: string | null;
  external_url?: string | null;
  backup_url?: string | null;
  scheduled_start?: string | null;
  actual_start?: string | null;
  end_time?: string | null;
  recording_url?: string | null;
  backup_message?: string | null;
  poster_url?: string | null;
};

type BurialLivestreamRecord = {
  id: string;
  slug: string;
  title: string;
  status: BurialLivestreamState;
  startsAt: string;
  actualStartAt: string | null;
  endsAt: string | null;
  platform: string | null;
  watchUrl: string | null;
  embedUrl: string | null;
  backupUrl: string | null;
  recordingUrl: string | null;
  backupMessage: string | null;
  posterUrl: string | null;
};

export type BurialLivestreamConfig = {
  watchUrl: string | null;
  embedUrl: string | null;
  backupUrl: string | null;
  recordingUrl: string | null;
  backupMessage: string | null;
  source: BurialLivestreamSource;
  status: BurialLivestreamState;
  title: string;
  startsAt: string;
  actualStartAt: string | null;
  endsAt: string | null;
  platform: string | null;
  posterUrl: string | null;
  environmentOverrideActive: boolean;
};

type BurialLivestreamResolutionInput = {
  mode: "development" | "test" | "production";
  allowDemoFallback: boolean;
  environment: {
    watchUrl: string | null;
    embedUrl: string | null;
    backupUrl: string | null;
  };
  databaseRecord: BurialLivestreamRecord | null;
  demoRecord: BurialLivestreamRecord | null;
};

const burialEvent = funeralEvents.find((event) => event.slug === "burial-service");
const fallbackTitle = burialEvent?.title || "Burial Service";
const fallbackStartsAt = burialEvent?.dateTime || "2026-07-03T07:30:00+01:00";

function cachedQuery<T>(keyParts: string[], fn: () => Promise<T>, options: { revalidate: number; tags: string[] }) {
  if (process.env.NODE_ENV === "test") {
    return fn;
  }
  return unstable_cache(fn, keyParts, options);
}

function parseUrlCandidate(value: string | null | undefined) {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (!trimmed) {
    return null;
  }
  try {
    return new URL(trimmed);
  } catch {
    return null;
  }
}

function normalizeSafeUrl(value: string | null | undefined, mode: "development" | "test" | "production") {
  const parsed = parseUrlCandidate(value);
  if (!parsed) {
    return null;
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    return null;
  }
  if (mode === "production" && parsed.protocol !== "https:") {
    return null;
  }
  return parsed.toString();
}

function normalizeHostname(url: URL) {
  return url.hostname.replace(/^www\./, "").toLowerCase();
}

function extractYouTubeVideoId(value: string | null | undefined) {
  const parsed = parseUrlCandidate(value);
  if (!parsed) {
    return null;
  }
  const host = normalizeHostname(parsed);

  if (host === "youtu.be") {
    return parsed.pathname.split("/").filter(Boolean)[0] || null;
  }

  if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
    if (parsed.pathname === "/watch") {
      return parsed.searchParams.get("v");
    }

    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments[0] === "live" || segments[0] === "embed") {
      return segments[1] || null;
    }
  }

  return null;
}

function buildYouTubeEmbedUrl(videoId: string, mode: "development" | "test" | "production") {
  return normalizeSafeUrl(`https://www.youtube.com/embed/${videoId}`, mode);
}

function isSafeEmbedUrl(value: string | null | undefined, mode: "development" | "test" | "production") {
  const normalized = normalizeSafeUrl(value, mode);
  if (!normalized) {
    return null;
  }
  const parsed = new URL(normalized);
  const host = normalizeHostname(parsed);

  if ((host === "youtube.com" || host === "youtube-nocookie.com") && parsed.pathname.startsWith("/embed/")) {
    return normalized;
  }
  if (host === "player.vimeo.com" && parsed.pathname.startsWith("/video/")) {
    return normalized;
  }
  if ((host === "facebook.com" || host === "m.facebook.com") && parsed.pathname === "/plugins/video.php") {
    return normalized;
  }

  return null;
}

function resolveEmbedUrl(embedCandidate: string | null | undefined, watchCandidate: string | null | undefined, mode: "development" | "test" | "production") {
  const explicitEmbed = isSafeEmbedUrl(embedCandidate, mode);
  if (explicitEmbed) {
    return explicitEmbed;
  }

  const embedVideoId = extractYouTubeVideoId(embedCandidate);
  if (embedVideoId) {
    return buildYouTubeEmbedUrl(embedVideoId, mode);
  }

  const watchVideoId = extractYouTubeVideoId(watchCandidate);
  if (watchVideoId) {
    return buildYouTubeEmbedUrl(watchVideoId, mode);
  }

  return null;
}

function mapDemoBurialLivestream(): BurialLivestreamRecord | null {
  const stream = demoLivestreams.find((item) => item.eventSlug === "burial-service" || item.slug.includes("burial"));
  if (!stream) {
    return null;
  }
  return {
    id: stream.id,
    slug: stream.slug,
    title: stream.title,
    status: stream.status as BurialLivestreamState,
    startsAt: stream.startsAt,
    actualStartAt: stream.actualStartAt,
    endsAt: stream.endsAt,
    platform: stream.platform,
    watchUrl: stream.externalUrl,
    embedUrl: stream.embedUrl,
    backupUrl: null,
    recordingUrl: stream.recordingUrl,
    backupMessage: stream.backupMessage || null,
    posterUrl: stream.posterUrl,
  };
}

function mapBurialLivestreamRow(row: BurialLivestreamRow): BurialLivestreamRecord {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    status: String(row.status || "scheduled").toLowerCase() as BurialLivestreamState,
    startsAt: row.scheduled_start || fallbackStartsAt,
    actualStartAt: row.actual_start || null,
    endsAt: row.end_time || null,
    platform: row.platform || null,
    watchUrl: row.external_url || null,
    embedUrl: row.embed_url || null,
    backupUrl: row.backup_url || null,
    recordingUrl: row.recording_url || null,
    backupMessage: row.backup_message || null,
    posterUrl: row.poster_url || null,
  };
}

async function readPublishedBurialLivestreamRow(): Promise<BurialLivestreamRecord | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const supabase = createPublicSupabaseClient();
  const { data, error } = await supabase
    .from("public_livestreams")
    .select("id, slug, title, event_slug, status, platform, embed_url, external_url, backup_url, scheduled_start, actual_start, end_time, recording_url, backup_message, poster_url")
    .or("event_slug.eq.burial-service,slug.ilike.%burial%")
    .order("scheduled_start", { ascending: true })
    .limit(1);

  if (error) {
    throw error;
  }

  const row = data?.[0] as BurialLivestreamRow | undefined;
  return row ? mapBurialLivestreamRow(row) : null;
}

export function resolveBurialLivestreamConfig({
  mode,
  allowDemoFallback,
  environment,
  databaseRecord,
  demoRecord,
}: BurialLivestreamResolutionInput): BurialLivestreamConfig {
  const envWatchUrl = normalizeSafeUrl(environment.watchUrl, mode);
  const envEmbedUrl = resolveEmbedUrl(environment.embedUrl, envWatchUrl || environment.watchUrl, mode);
  const envBackupUrl = normalizeSafeUrl(environment.backupUrl, mode);
  const hasEnvironmentOverride = Boolean(envWatchUrl || envEmbedUrl || envBackupUrl);

  const activeRecord = databaseRecord || (allowDemoFallback ? demoRecord : null);
  const source: BurialLivestreamSource = hasEnvironmentOverride
    ? "environment"
    : databaseRecord
      ? "database"
      : allowDemoFallback && demoRecord
        ? "demo"
        : "unconfigured";

  const recordWatchUrl = normalizeSafeUrl(activeRecord?.watchUrl, mode);
  const recordEmbedUrl = resolveEmbedUrl(activeRecord?.embedUrl, activeRecord?.watchUrl, mode);
  const recordBackupUrl = normalizeSafeUrl(activeRecord?.backupUrl, mode);
  const recordRecordingUrl = normalizeSafeUrl(activeRecord?.recordingUrl, mode);

  return {
    watchUrl: hasEnvironmentOverride ? envWatchUrl : recordWatchUrl,
    embedUrl: hasEnvironmentOverride ? envEmbedUrl : recordEmbedUrl,
    backupUrl: hasEnvironmentOverride ? envBackupUrl : recordBackupUrl,
    recordingUrl: recordRecordingUrl,
    backupMessage: activeRecord?.backupMessage || null,
    source,
    status: activeRecord?.status || "scheduled",
    title: activeRecord?.title || fallbackTitle,
    startsAt: activeRecord?.startsAt || fallbackStartsAt,
    actualStartAt: activeRecord?.actualStartAt || null,
    endsAt: activeRecord?.endsAt || null,
    platform: activeRecord?.platform || null,
    posterUrl: activeRecord?.posterUrl || null,
    environmentOverrideActive: hasEnvironmentOverride,
  };
}

export async function getBurialLivestreamConfigUncached(): Promise<BurialLivestreamConfig> {
  const [databaseRecord, demoRecord] = await Promise.all([
    readPublishedBurialLivestreamRow().catch(() => null),
    Promise.resolve(mapDemoBurialLivestream()),
  ]);

  return resolveBurialLivestreamConfig({
    mode: getNodeEnv(),
    allowDemoFallback: isExplicitDemoModeEnabled(),
    environment: getBurialLivestreamEnv(),
    databaseRecord,
    demoRecord,
  });
}

export const getBurialLivestreamConfig = cachedQuery(["public-burial-livestream-config"], getBurialLivestreamConfigUncached, {
  revalidate: 120,
  tags: ["public-content", "livestreams"],
});

export function getBurialLivestreamPrimaryUrl(config: BurialLivestreamConfig) {
  return config.watchUrl;
}

export function getBurialLivestreamAction(config: BurialLivestreamConfig) {
  if (config.status === "ended" && config.recordingUrl) {
    return { href: config.recordingUrl, label: "Watch Replay" };
  }
  if (config.status === "live" && config.watchUrl) {
    return { href: config.watchUrl, label: "Watch Live Now" };
  }
  if (config.watchUrl) {
    return { href: config.watchUrl, label: "View Livestream Details" };
  }
  if (config.backupUrl) {
    return { href: config.backupUrl, label: "Open Backup Viewing Link" };
  }
  return null;
}
