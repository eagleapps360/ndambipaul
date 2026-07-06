"use client";

import Image from "next/image";
import { useMemo, useState } from "react";
import { getMemorialObjectPosition } from "@/lib/memorial-images";
import type { GalleryItemPublic } from "@/lib/public-types";

export default function GalleryLightbox({ items }: { items: GalleryItemPublic[] }) {
  const [active, setActive] = useState<GalleryItemPublic | null>(null);
  const [kindFilter, setKindFilter] = useState<"all" | "image" | "video">("all");
  const [albumFilter, setAlbumFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const albums = useMemo(
    () =>
      items
        .filter((item) => item.albumSlug && item.albumTitle)
        .map((item) => ({ slug: item.albumSlug as string, title: item.albumTitle }))
        .filter((item, index, list) => list.findIndex((candidate) => candidate.slug === item.slug) === index),
    [items],
  );
  const categories = useMemo(
    () =>
      items
        .filter((item) => item.categorySlug && item.category)
        .map((item) => ({ slug: item.categorySlug as string, title: item.category as string }))
        .filter((item, index, list) => list.findIndex((candidate) => candidate.slug === item.slug) === index),
    [items],
  );
  const filteredItems = useMemo(
    () =>
      items.filter((item) => {
        if (kindFilter !== "all" && item.kind !== kindFilter) return false;
        if (albumFilter !== "all" && item.albumSlug !== albumFilter) return false;
        if (categoryFilter !== "all" && item.categorySlug !== categoryFilter) return false;
        return true;
      }),
    [albumFilter, categoryFilter, items, kindFilter],
  );

  return (
    <>
      <div className="adminFilterBar">
        <label>
          All / media type
          <select value={kindFilter} onChange={(event) => setKindFilter(event.target.value as "all" | "image" | "video")}>
            <option value="all">All</option>
            <option value="image">Images</option>
            <option value="video">Videos</option>
          </select>
        </label>
        <label>
          Album
          <select value={albumFilter} onChange={(event) => setAlbumFilter(event.target.value)}>
            <option value="all">All Media</option>
            {albums.map((album) => (
              <option key={album.slug} value={album.slug}>
                {album.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Category
          <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
            <option value="all">All categories</option>
            {categories.map((category) => (
              <option key={category.slug} value={category.slug}>
                {category.title}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="galleryGrid">
        {filteredItems.map((item) => (
          <button key={item.id} className="galleryCard" onClick={() => setActive(item)}>
            <div className="galleryThumb">
              <Image
                src={item.posterUrl}
                alt={item.altText || item.title}
                fill
                sizes="(max-width: 800px) 100vw, 33vw"
                style={{ objectPosition: getMemorialObjectPosition(item.posterUrl) }}
              />
              {item.kind === "video" ? <span className="playBadge">Play</span> : null}
            </div>
            <div className="galleryMeta">
              <strong>{item.title}</strong>
              <span>
                {(item.albumTitle || item.category || "All Media")} · {item.contributor}
              </span>
            </div>
          </button>
        ))}
      </div>
      {!filteredItems.length ? <p className="subtle">No approved media matches the current filters yet.</p> : null}

      {active ? (
        <dialog className="lightbox" open aria-label={active.title}>
          <button className="closeButton" onClick={() => setActive(null)}>
            Close
          </button>
          <div className="lightboxBody">
            {active.kind === "video" ? (
              <iframe
                title={active.title}
                src={active.publicUrl}
                allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            ) : (
              <div className="lightboxImage">
                <Image
                  src={active.publicUrl}
                  alt={active.altText || active.title}
                  fill
                  sizes="90vw"
                  style={{ objectPosition: getMemorialObjectPosition(active.publicUrl) }}
                />
              </div>
            )}
            <div className="lightboxCopy">
              <h3>{active.title}</h3>
              <p>{active.caption}</p>
              <small>
                {active.contributor} · {active.date}
              </small>
            </div>
          </div>
        </dialog>
      ) : null}
    </>
  );
}
