import SectionTitle from "@/components/SectionTitle";
import GalleryLightbox from "@/components/GalleryLightbox";
import { MediaUploadForm } from "@/components/Forms";
import { getApprovedGalleryItems } from "@/lib/content";
import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Gallery",
  description: "Browse approved photographs and video memories of Pa Ndambi Paul Angemba, organised into moderated public gallery albums.",
  path: "/gallery",
});

export default async function GalleryPage() {
  const items = await getApprovedGalleryItems();
  const albumMap = new Map<string, { title: string; category: string; count: number }>();
  const categoryMap = new Map<string, { title: string; count: number }>();
  let unassignedCount = 0;
  items.forEach((item) => {
    const galleryItem = item as { albumSlug?: string | null; albumTitle?: string | null; category?: string | null; categorySlug?: string | null };
    if (galleryItem.albumSlug && galleryItem.albumTitle) {
      const existing = albumMap.get(galleryItem.albumSlug);
      if (existing) {
        existing.count += 1;
      } else {
        albumMap.set(galleryItem.albumSlug, {
          title: galleryItem.albumTitle,
          category: galleryItem.category || "Unassigned category",
          count: 1,
        });
      }
    }
    if (galleryItem.category) {
      const key = galleryItem.categorySlug || galleryItem.category;
      const existingCategory = categoryMap.get(key);
      if (existingCategory) {
        existingCategory.count += 1;
      } else {
        categoryMap.set(key, { title: galleryItem.category, count: 1 });
      }
    }
    if (!galleryItem.albumSlug && !galleryItem.category) {
      unassignedCount += 1;
    }
  });

  return (
    <main className="pageMain">
      <section className="pageHero">
        <p className="kicker">Gallery</p>
        <h1>Moments preserved with care</h1>
        <p>Approved photographs and video memories are grouped into albums and presented with captions, dates and contributor credit.</p>
      </section>

      <section className="section">
        <SectionTitle eyebrow="Gallery" title="Moderated photos and video memories" />
        <div className="albumList">
          <article className="albumCard">
            <strong>All Media</strong>
            <span>{items.length} approved items</span>
          </article>
          {[...categoryMap.entries()].map(([slug, category]) => (
            <article key={slug} className="albumCard">
              <strong>{category.title}</strong>
              <span>Category · {category.count} items</span>
            </article>
          ))}
          {[...albumMap.entries()].map(([slug, album]) => (
            <article key={slug} className="albumCard">
              <strong>{album.title}</strong>
              <span>
                {album.category} · {album.count} items
              </span>
            </article>
          ))}
          {unassignedCount ? (
            <article className="albumCard">
              <strong>Unassigned in All Media</strong>
              <span>{unassignedCount} approved items awaiting classification</span>
            </article>
          ) : null}
        </div>
        <p className="subtle">Approved but unassigned media appears in All Media and stays out of named album and category groupings until the family organises it.</p>
        <GalleryLightbox items={items} />
      </section>

      <section className="section splitLayout">
        <div>
          <SectionTitle eyebrow="Contribute" title="Submit media for moderation" copy="Public uploads remain private until approved. Signed URLs and private storage should be used when Supabase storage is wired in." />
        </div>
        <MediaUploadForm />
      </section>
    </main>
  );
}
