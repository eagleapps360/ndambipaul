import type { BurialLivestreamConfig } from "@/lib/burial-livestream";

export const LIVESTREAM_TIMEZONE = "Africa/Douala";

export type NoticeState = "scheduled" | "live" | "replay" | "ended";
export type NoticeEventKey = "burial";

export type LivestreamNoticeState = {
  eventKey: NoticeEventKey;
  state: NoticeState;
  title: string;
  message: string;
  startsAt: string;
  streamUrl: string | null;
  replayUrl: string | null;
  detailsHref: string;
  programmeHref: string;
  dismissKey: string;
  modal: boolean;
};

export const LIVESTREAM_NOTICE_ACTIVE_START = "2026-07-03T00:00:00+01:00";
export const LIVESTREAM_NOTICE_ACTIVE_END = "2026-07-04T00:00:00+01:00";
export const LIVESTREAM_NOTICE_DISMISS_KEY = "ndambi-burial-livestream-dismissed-2026-07-03";
export const BURIAL_LIVESTREAM_START = "2026-07-03T07:30:00+01:00";

const burialFallbackDurationMs = 5 * 60 * 60 * 1000;

function isPopupDateActive(now: number) {
  return now >= new Date(LIVESTREAM_NOTICE_ACTIVE_START).getTime() && now < new Date(LIVESTREAM_NOTICE_ACTIVE_END).getTime();
}

function deriveState(config: BurialLivestreamConfig, now: number) {
  const startsAt = config.actualStartAt || config.startsAt || BURIAL_LIVESTREAM_START;
  const startsAtMs = new Date(startsAt).getTime();
  const fallbackEndMs = startsAtMs + burialFallbackDurationMs;
  const rawEndsAtMs = config.endsAt ? new Date(config.endsAt).getTime() : null;
  const endsAtMs = rawEndsAtMs && rawEndsAtMs > startsAtMs ? rawEndsAtMs : fallbackEndMs;
  const status = String(config.status || "scheduled").toLowerCase();

  if (status === "ended") {
    return config.recordingUrl ? "replay" : "ended";
  }
  if (status === "live" && now >= startsAtMs) {
    return "live";
  }
  if (now < startsAtMs) {
    return "scheduled";
  }
  if (now <= endsAtMs) {
    return status === "scheduled" ? "scheduled" : "live";
  }
  return config.recordingUrl ? "replay" : "ended";
}

export function getLivestreamNoticeState(config: BurialLivestreamConfig, now = Date.now()): LivestreamNoticeState | null {
  if (!isPopupDateActive(now)) {
    return null;
  }

  const burialState = deriveState(config, now);
  const burialStartsAt = config.actualStartAt || config.startsAt || BURIAL_LIVESTREAM_START;

  if (now < new Date(burialStartsAt).getTime() && burialState === "scheduled") {
    return {
      eventKey: "burial",
      state: "scheduled",
      title: "Burial Service Livestream",
      message: "The Burial Service will begin today at 7:30 AM Cameroon time.",
      startsAt: burialStartsAt,
      streamUrl: config.watchUrl || config.backupUrl || null,
      replayUrl: config.recordingUrl || null,
      detailsHref: "/livestreams#burial-service",
      programmeHref: "/programme",
      dismissKey: LIVESTREAM_NOTICE_DISMISS_KEY,
      modal: false,
    };
  }

  if (burialState === "live") {
    return {
      eventKey: "burial",
      state: "live",
      title: "We Are Live",
      message: "The Burial Service for Pa Ndambi Paul Angemba is now live.",
      startsAt: burialStartsAt,
      streamUrl: config.watchUrl || config.backupUrl || null,
      replayUrl: config.recordingUrl || null,
      detailsHref: "/livestreams#burial-service",
      programmeHref: "/programme",
      dismissKey: LIVESTREAM_NOTICE_DISMISS_KEY,
      modal: true,
    };
  }

  if (burialState === "replay") {
    return {
      eventKey: "burial",
      state: "replay",
      title: "Burial Service Replay",
      message: "The live Burial Service has ended. You can now watch the replay.",
      startsAt: burialStartsAt,
      streamUrl: null,
      replayUrl: config.recordingUrl || null,
      detailsHref: "/livestreams#burial-service",
      programmeHref: "/programme",
      dismissKey: LIVESTREAM_NOTICE_DISMISS_KEY,
      modal: false,
    };
  }

  return {
    eventKey: "burial",
    state: "ended",
    title: "Burial Service Livestream",
    message: "The Burial Service livestream has ended. A replay will be shared when available.",
    startsAt: burialStartsAt,
    streamUrl: null,
    replayUrl: null,
    detailsHref: "/livestreams#burial-service",
    programmeHref: "/programme",
    dismissKey: LIVESTREAM_NOTICE_DISMISS_KEY,
    modal: false,
  };
}
