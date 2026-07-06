alter table public.media_items
  add column if not exists storage_driver text,
  add column if not exists private_path text,
  add column if not exists public_path text,
  add column if not exists public_url text,
  add column if not exists thumbnail_path text,
  add column if not exists thumbnail_url text,
  add column if not exists display_path text,
  add column if not exists display_url text,
  add column if not exists poster_path text,
  add column if not exists poster_url text,
  add column if not exists checksum_sha256 text,
  add column if not exists upload_id text,
  add column if not exists upload_status text not null default 'pending' check (upload_status in ('pending', 'completed', 'failed', 'abandoned')),
  add column if not exists processing_status text not null default 'pending' check (processing_status in ('pending', 'published', 'failed')),
  add column if not exists publication_error text;

create index if not exists media_items_storage_driver_idx on public.media_items(storage_driver);
create index if not exists media_items_upload_id_idx on public.media_items(upload_id);
create index if not exists media_items_processing_status_idx on public.media_items(processing_status);

create or replace view public.public_media_gallery
as
select
  m.id,
  m.tribute_id,
  m.gallery_album_slug,
  coalesce(a.title, m.gallery_album_title, m.gallery_album_slug) as gallery_album_title,
  m.media_category,
  m.media_type,
  m.mime_type,
  m.file_size,
  m.caption,
  m.alt_text,
  m.contributor_name,
  m.featured,
  m.display_order,
  m.published_at,
  m.created_at,
  m.storage_bucket,
  coalesce(m.public_url, case when m.storage_bucket is not null and m.original_storage_path is not null then 'private:' || m.storage_bucket || ':' || m.original_storage_path else null end) as original_url,
  coalesce(m.thumbnail_url, case when m.storage_bucket is not null and m.thumbnail_storage_path is not null then 'private:' || m.storage_bucket || ':' || m.thumbnail_storage_path else null end) as thumbnail_url,
  coalesce(m.poster_url, case when m.storage_bucket is not null and m.poster_storage_path is not null then 'private:' || m.storage_bucket || ':' || m.poster_storage_path else null end) as poster_url,
  m.public_url,
  m.display_url
from public.media_items m
left join public.gallery_albums a on a.slug = m.gallery_album_slug
where m.moderation_status = 'approved'
  and m.archived_at is null
  and m.published_at is not null;
