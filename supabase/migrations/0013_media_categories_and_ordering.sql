create table if not exists public.gallery_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text,
  cover_media_id uuid references public.media_items(id) on delete set null,
  display_order int not null default 0,
  is_published boolean not null default false,
  is_active boolean not null default true,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.gallery_categories enable row level security;

drop policy if exists "content editors manage gallery categories" on public.gallery_categories;
create policy "content editors manage gallery categories" on public.gallery_categories
  for all using (public.has_admin_role(array['owner', 'administrator', 'content_editor', 'moderator']))
  with check (public.has_admin_role(array['owner', 'administrator', 'content_editor', 'moderator']));

alter table public.media_items
  add column if not exists gallery_category_slug text,
  add column if not exists gallery_category_title text,
  add column if not exists album_position int not null default 0,
  add column if not exists category_position int not null default 0,
  add column if not exists featured_position int not null default 0;

create index if not exists media_items_gallery_album_slug_idx on public.media_items(gallery_album_slug);
create index if not exists media_items_gallery_category_slug_idx on public.media_items(gallery_category_slug);
create index if not exists media_items_assignment_state_idx on public.media_items(moderation_status, archived_at, gallery_album_slug, gallery_category_slug);
create index if not exists media_items_album_position_idx on public.media_items(gallery_album_slug, album_position);
create index if not exists media_items_category_position_idx on public.media_items(gallery_category_slug, category_position);
create index if not exists media_items_featured_position_idx on public.media_items(featured, featured_position);
create index if not exists gallery_categories_display_order_idx on public.gallery_categories(display_order);

create or replace view public.public_media_gallery
as
select
  m.id,
  m.tribute_id,
  m.gallery_album_slug,
  coalesce(a.title, m.gallery_album_title, m.gallery_album_slug) as gallery_album_title,
  m.gallery_category_slug,
  coalesce(c.title, m.gallery_category_title, m.media_category, m.gallery_category_slug) as gallery_category_title,
  coalesce(m.media_category, m.gallery_category_title, c.title, m.gallery_category_slug) as media_category,
  m.media_type,
  m.mime_type,
  m.file_size,
  m.caption,
  m.alt_text,
  m.contributor_name,
  m.featured,
  m.display_order,
  m.album_position,
  m.category_position,
  m.featured_position,
  m.published_at,
  m.created_at,
  m.storage_bucket,
  coalesce(m.public_url, case when m.storage_bucket is not null and m.original_storage_path is not null then 'private:' || m.storage_bucket || ':' || m.original_storage_path else null end) as original_url,
  coalesce(m.thumbnail_url, case when m.storage_bucket is not null and m.thumbnail_storage_path is not null then 'private:' || m.storage_bucket || ':' || m.thumbnail_storage_path else null end) as thumbnail_url,
  coalesce(m.poster_url, case when m.storage_bucket is not null and m.poster_storage_path is not null then 'private:' || m.storage_bucket || ':' || m.poster_storage_path else null end) as poster_url,
  m.public_url,
  m.display_url
from public.media_items m
left join public.gallery_albums a on a.slug = m.gallery_album_slug and coalesce(a.archived_at is null, true) and coalesce(a.is_active, true)
left join public.gallery_categories c on c.slug = m.gallery_category_slug and c.archived_at is null and c.is_active = true
where m.moderation_status = 'approved'
  and m.archived_at is null
  and m.published_at is not null;

drop trigger if exists set_updated_at_gallery_categories on public.gallery_categories;
create trigger set_updated_at_gallery_categories
before update on public.gallery_categories
for each row execute function public.set_updated_at();
