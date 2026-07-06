import Image from "next/image";
import Link from "next/link";
import Reveal from "@/components/Reveal";
import SiteLogo from "@/components/SiteLogo";
import SectionTitle from "@/components/SectionTitle";
import HomeHeroPortrait from "@/components/HomeHeroPortrait";
import { DonationForm, TeamForm } from "@/components/Forms";
import EventCountdown from "@/components/EventCountdown";
import HomePhotoConstellation from "@/components/HomePhotoConstellation";
import JsonLd from "@/components/JsonLd";
import TributeCard from "@/components/TributeCard";
import { getBurialLivestreamAction, getBurialLivestreamConfig, getBurialLivestreamPrimaryUrl } from "@/lib/burial-livestream";
import {
  getApprovedGalleryItems,
  getFeaturedTributes,
  getPublicCoordinators,
  getPublicSiteSettings,
  getActiveTeams,
} from "@/lib/content";
import { funeralDateRangeDisplay, funeralEvents } from "@/lib/events";
import { getMemorialObjectPosition } from "@/lib/memorial-images";
import { absoluteUrl, buildPageMetadata } from "@/lib/seo";
import { buildBreadcrumbJsonLd, buildPersonJsonLd, buildProgrammeEventJsonLd, buildWebsiteJsonLd } from "@/lib/structured-data";

export const metadata = buildPageMetadata({
  title: "Life and Legacy",
  description:
    "Celebrate the life and enduring legacy of Pa Ndambi Paul Angemba through his biography, tributes, gallery, funeral programme, livestreams, coordinators, volunteering and support information.",
  path: "/",
});

export default async function HomePage() {
  const [site, featuredTributes, featuredGallery, coordinatorGroups, teams, burialLivestreamConfig] = await Promise.all([
    getPublicSiteSettings(),
    getFeaturedTributes(),
    getApprovedGalleryItems(),
    getPublicCoordinators(),
    getActiveTeams(),
    getBurialLivestreamConfig(),
  ]);
  const portraitSrc = "/images/pa-ndambi/pa-ndambi-blue-cutout.png";
  const heroParticles = Array.from({ length: 10 }, (_, index) => index);
  const whatsappShareUrl = `https://wa.me/237675079266?text=${encodeURIComponent(`${site.shareText}\n${absoluteUrl("/")}`)}`;
  const burialEvent = funeralEvents.find((event) => event.slug === "burial-service");
  const burialAction = getBurialLivestreamAction(burialLivestreamConfig);
  const burialWatchUrl = getBurialLivestreamPrimaryUrl(burialLivestreamConfig);
  const burialStatusLabel =
    burialLivestreamConfig.status === "live"
      ? "LIVE NOW"
      : burialLivestreamConfig.status === "ended"
        ? "REPLAY AVAILABLE"
        : burialEvent?.streamStatusUpcoming || "UPCOMING";

  return (
    <main>
      <section className="hero memorialHero">
        <div className="memorialBackground" aria-hidden="true">
          <div className="memorialLight memorialLightOne" />
          <div className="memorialLight memorialLightTwo" />
          <div className="memorialSweep" />
          <div className="memorialCorner memorialCornerTopLeft" />
          <div className="memorialCorner memorialCornerBottomRight" />
          <div className="memorialLine" />
          <div className="memorialParticles">
            {heroParticles.map((particle) => (
              <span key={particle} className={`memorialParticle memorialParticle${particle + 1}`} />
            ))}
          </div>
        </div>
        <div className="heroContent memorialHeroContent">
          <div className="heroCopy memorialHeroCopy">
            <p className="kicker memorialKicker">In Loving Memory</p>
            <h1 className="memorialHeading">
              <span className="memorialHeadingIntro">Celebrating the Life and Legacy of</span>
              <span className="memorialHeadingName">Pa Ndambi Paul Angemba</span>
            </h1>
            <p className="subtitle memorialSubtitle">A life of love, wisdom, faith, and legacy.</p>
            <div className="memorialMeta" aria-label="Memorial dates and funeral information">
              <p className="dates memorialDates">14 September 1951 – 7 June 2026</p>
              <p className="memorialFuneralLine">Wake Service / Camp Fire and Burial Service · {funeralDateRangeDisplay}</p>
            </div>
            <div className="actions memorialActions">
              <Link className="button memorialButton" href="/biography">
                Explore His Story
              </Link>
              <Link className="button ghost memorialButton memorialButtonGhost" href="/tributes">
                Leave a Tribute
              </Link>
            </div>
            <div className="memorialSecondaryActions" aria-label="Additional memorial links">
              <Link href="/programme">View Funeral Programme</Link>
              <Link href="/gallery">Browse the Gallery</Link>
            </div>
            <div className="scrollIndicator" aria-hidden="true">
              <span>Scroll to remember</span>
              <div className="scrollIndicatorTrack">
                <div className="scrollIndicatorDot" />
              </div>
              <div className="scrollIndicatorArrow" />
            </div>
          </div>
          <HomeHeroPortrait src={portraitSrc} alt="Portrait of Pa Ndambi Paul Angemba in blue regalia" />
        </div>
      </section>

      <Reveal>
        <HomePhotoConstellation />
      </Reveal>

      <Reveal>
        <section className="section introGrid">
          <div>
            <SectionTitle eyebrow="Featured Biography" title="A legacy written in people" copy={site.hero.biographyExcerpt} />
            <Link className="textLink" href="/biography">
              Continue to the full biography
            </Link>
          </div>
          <div className="memorialFacts">
            {site.venueHighlights.map((item) => (
              <article key={item.label} className="featuredBiographyEvent">
                <span>{item.label}</span>
                <p className="featuredBiographyVenue">{item.venue}</p>
                <p className="featuredBiographyDate">{item.date}</p>
              </article>
            ))}
          </div>
        </section>
      </Reveal>

      <Reveal>
        <section className="section">
          <SectionTitle eyebrow="Featured Tributes" title="Words from family, church and friends" />
          <div className="tributeGrid">
            {featuredTributes.map((tribute) => (
              <TributeCard key={tribute.slug} tribute={{ ...tribute, createdAt: tribute.publishedAt || tribute.submittedAt }} compact />
            ))}
          </div>
        </section>
      </Reveal>

      <Reveal>
        <section className="section">
          <SectionTitle eyebrow="Gallery Preview" title="Photographs and video memories" />
          <div className="previewGrid">
            {featuredGallery.slice(0, 4).map((item) => (
              <article key={item.id} className="previewCard">
                <div className="previewMedia">
                  <Image
                    src={item.posterUrl}
                    alt={item.altText || item.title}
                    fill
                    sizes="(max-width: 900px) 100vw, 25vw"
                    style={{ objectPosition: getMemorialObjectPosition(item.posterUrl) }}
                  />
                </div>
                <div className="previewCopy">
                  <strong>{item.title}</strong>
                  <span>{item.albumTitle}</span>
                </div>
              </article>
            ))}
          </div>
          <div className="sectionActions">
            <Link className="button darkButton" href="/gallery">
              Open full gallery
            </Link>
          </div>
        </section>
      </Reveal>

      <Reveal>
        <section className="section programmePreviewSection">
          <SectionTitle
            eyebrow="Funeral Programme"
            title="2-4 July 2026"
            copy="A concise guide to the memorial weekend, with the full public service order available on the dedicated programme page."
          />
          <div className="programmePreviewList">
            <article className="programmePreviewCard">
              <span>Thursday, 2 July</span>
              <h3>Wake Service</h3>
            </article>
            <article className="programmePreviewCard">
              <span>Friday, 3 July</span>
              <h3>Funeral and Burial</h3>
            </article>
            <article className="programmePreviewCard">
              <span>4 July 2026</span>
              <h3>Family Meeting and Departure</h3>
            </article>
          </div>
          <div className="sectionActions">
            <Link className="button darkButton" href="/programme">
              View Full Programme
            </Link>
          </div>
        </section>
      </Reveal>

      <Reveal>
        <section className="section memorialEventsSection">
          <SectionTitle
            eyebrow="Upcoming Funeral Events"
            title="Upcoming Funeral Events"
            copy="Join the family in Mbengwi as we gather to honour, remember and lay Pa Ndambi Paul Angemba to rest."
          />
          <div className="memorialEventGrid">
            {funeralEvents.map((event) => (
              <article
                key={event.id}
                className={event.variant === "wake" ? "memorialEventCard memorialEventCardWake" : "memorialEventCard memorialEventCardBurial"}
              >
                <div className="memorialEventTopLine" />
                <div className="memorialEventLabelRow">
                  <span className="memorialEventLabel">{event.label}</span>
                  <span className="memorialEventIcon" aria-hidden="true">
                    {event.variant === "wake" ? "✦" : "✝"}
                  </span>
                </div>
                <h3>{event.title}</h3>
                <time className="memorialEventDateTime" dateTime={event.dateTime}>
                  {event.displayDateTime}
                </time>
                <p className="memorialEventVenue">
                  <span>{event.venue}</span>
                  {event.locationNote ? <span>{event.locationNote}</span> : null}
                </p>
                <p className="memorialEventDescription">{event.description}</p>
                <EventCountdown
                  targetDate={event.dateTime}
                  label={event.countdownLabel}
                  completedLabel={event.completedLabel}
                  inverse={event.variant === "burial"}
                />
                <div className="cardActions">
                  <Link className={event.variant === "wake" ? "button memorialEventButton" : "button memorialEventButton memorialEventButtonInverse"} href="/programme">
                    View Details
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>
      </Reveal>

      <Reveal>
        <section className="section memorialStreamsSection">
          <SectionTitle
            eyebrow="Livestream"
            title="Watch the Burial Service Live"
            copy="The Burial Service livestream will appear here once the family publishes the broadcast details."
          />
          <div className="memorialStreamGrid">
            {burialEvent ? (
              <article className="memorialStreamCard">
                <div className="memorialStreamHeader">
                  <span className="memorialStreamStatus">{burialStatusLabel}</span>
                  <h3>{burialEvent.title}</h3>
                </div>
                <time className="memorialStreamDateTime" dateTime={burialEvent.dateTime}>
                  {burialEvent.displayDateTime}
                </time>
                <div className="memorialStreamPlaceholder" aria-hidden="true">
                  <span />
                </div>
                <p className="memorialStreamCopy">
                  {burialLivestreamConfig.status === "ended" && burialLivestreamConfig.recordingUrl
                    ? "Replay is now available for the Burial Service."
                    : burialLivestreamConfig.watchUrl || burialLivestreamConfig.embedUrl || burialLivestreamConfig.backupUrl
                      ? "Open the active Burial livestream or use the backup link if the stream changes."
                      : "Livestream link will be available soon."}
                </p>
                <div className="cardActions">
                  {burialAction ? (
                    <a className="textLink" href={burialAction.href} target="_blank" rel="noreferrer">
                      {burialAction.label}
                    </a>
                  ) : (
                    <span className="subtle">Livestream link will be available soon.</span>
                  )}
                  {burialLivestreamConfig.backupUrl && burialLivestreamConfig.backupUrl !== burialWatchUrl ? (
                    <a className="textLink" href={burialLivestreamConfig.backupUrl} target="_blank" rel="noreferrer">
                      Open backup viewing link
                    </a>
                  ) : null}
                </div>
              </article>
            ) : null}
          </div>
        </section>
      </Reveal>

      <section className="band">
        <div>
          <strong>Share a memory with the family</strong>
          <span>Tributes and gallery uploads are reviewed before they become public.</span>
        </div>
        <a className="button light" href={whatsappShareUrl} target="_blank" rel="noopener noreferrer">
          Share via WhatsApp
        </a>
      </section>

      <Reveal>
        <section className="section splitLayout">
          <div>
            <SectionTitle eyebrow="Join a Team" title="Serve with warmth, dignity and care" copy="Volunteer support is organised by coordinators and all registrations begin as pending." />
          </div>
          <TeamForm teams={teams} />
        </section>
      </Reveal>

      <Reveal>
        <section className="section splitLayout">
          <div>
            <SectionTitle eyebrow="Support the Family" title="Cash, in kind, mobile money or card" copy="Donation information is organised with accountability in mind and should never expose private finance details publicly." />
          </div>
          <DonationForm />
        </section>
      </Reveal>

      <Reveal>
        <section className="section">
          <SectionTitle eyebrow="Coordinators" title="Public-facing departments" copy="Only contacts marked public appear on the memorial website." />
          <div className="coordinatorGrid">
            {coordinatorGroups.slice(0, 6).map((group) => (
              <article key={group.title} className="coordinatorCard">
                <span className="avatar">{group.title[0]}</span>
                <h3>{group.title}</h3>
                <p>{group.description}</p>
                {group.contacts.filter((contact) => contact.publicPhone || contact.publicEmail).map((contact) => (
                  <small key={contact.id}>
                    {contact.name} · {contact.phone}
                  </small>
                ))}
              </article>
            ))}
          </div>
          <div className="sectionActions">
            <Link className="textLink" href="/coordinators">
              View all departments
            </Link>
          </div>
        </section>
      </Reveal>

      <footer className="footer">
        <div className="footerBrand">
          <SiteLogo label={site.memorialName} />
        </div>
        <p>{site.subtitle}</p>
        <Link href="/admin">Administrator area</Link>
      </footer>
      <JsonLd
        data={[
          buildWebsiteJsonLd(),
          buildPersonJsonLd(),
          buildBreadcrumbJsonLd([
            { name: "Home", path: "/" },
          ]),
          ...funeralEvents.map((event) =>
            buildProgrammeEventJsonLd({
              title: event.title,
              description: event.description,
              path: `/programme/${event.slug}`,
              startDate: event.dateTime,
              locationName: event.venue,
            }),
          ),
        ]}
      />
    </main>
  );
}
