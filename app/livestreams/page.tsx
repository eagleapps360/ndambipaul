import EventCountdown from "@/components/EventCountdown";
import SectionTitle from "@/components/SectionTitle";
import { getBurialLivestreamAction, getBurialLivestreamConfig, getBurialLivestreamPrimaryUrl } from "@/lib/burial-livestream";
import { funeralEvents } from "@/lib/events";
import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Livestreams",
  description: "Watch the Burial Service livestream for Pa Ndambi Paul Angemba from anywhere once the family publishes the broadcast link.",
  path: "/livestreams",
});

export default async function LivestreamsPage() {
  const burialLivestreamConfig = await getBurialLivestreamConfig();
  const burialEvent = funeralEvents.find((event) => event.slug === "burial-service");

  if (!burialEvent) {
    return null;
  }

  const action = getBurialLivestreamAction(burialLivestreamConfig);
  const watchUrl = getBurialLivestreamPrimaryUrl(burialLivestreamConfig);
  const statusLabel =
    burialLivestreamConfig.status === "live"
      ? "LIVE NOW"
      : burialLivestreamConfig.status === "ended"
        ? "REPLAY"
        : burialEvent.streamStatusUpcoming;

  return (
    <main className="pageMain">
      <section className="pageHero">
        <p className="kicker">Livestreams</p>
        <h1>Watch the Burial Service Live</h1>
        <p>
          {burialLivestreamConfig.watchUrl || burialLivestreamConfig.embedUrl || burialLivestreamConfig.backupUrl
            ? "Use the active Burial Service livestream below. If the main stream changes, the backup link will update here as well."
            : "The Burial Service livestream link will appear here once the family publishes it."}
        </p>
      </section>

      <section className="section livestreamStack">
        <article id={burialEvent.slug} className="streamCard memorialWatchCard">
          <div>
            <SectionTitle
              eyebrow={statusLabel}
              title={burialEvent.title}
              copy={
                burialLivestreamConfig.watchUrl || burialLivestreamConfig.embedUrl || burialLivestreamConfig.backupUrl
                  ? `Public livestream source: ${burialLivestreamConfig.source}.`
                  : "Livestream access details will appear here for the Burial Service."
              }
            />
            <time className="memorialStreamDateTime" dateTime={burialEvent.dateTime}>
              {burialEvent.displayDateTime}
            </time>
            <EventCountdown
              targetDate={burialEvent.dateTime}
              label={burialEvent.countdownLabel}
              completedLabel={burialEvent.completedLabel}
            />
          </div>
          <div className="streamEmbed memorialStreamEmbedPlaceholder">
            {burialLivestreamConfig.embedUrl ? (
              <iframe
                src={burialLivestreamConfig.embedUrl}
                title="Burial Service livestream"
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
              />
            ) : (
              <div className="memorialStreamPlaceholder memorialStreamPlaceholderLarge" aria-hidden="true">
                <span />
              </div>
            )}
            {burialLivestreamConfig.backupMessage ? <p className="subtle">{burialLivestreamConfig.backupMessage}</p> : null}
            <div className="cardActions">
              {action ? (
                <a className="button" href={action.href} target="_blank" rel="noreferrer">
                  {action.label}
                </a>
              ) : (
                <span className="subtle">Livestream link will be available soon.</span>
              )}
              {burialLivestreamConfig.backupUrl && burialLivestreamConfig.backupUrl !== watchUrl ? (
                <a className="textLink" href={burialLivestreamConfig.backupUrl} target="_blank" rel="noreferrer">
                  Open backup viewing link
                </a>
              ) : null}
            </div>
          </div>
        </article>
      </section>
    </main>
  );
}
