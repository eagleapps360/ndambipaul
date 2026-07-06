alter table public.livestreams
  add column if not exists backup_url text;

alter table public.livestreams
  add column if not exists poster_url text;

alter table public.livestreams
  add column if not exists publication_state text not null default 'published'
    check (publication_state in ('draft', 'published', 'archived'));

drop view if exists public.public_livestreams;

create view public.public_livestreams
as
select
  l.id,
  l.slug,
  l.title,
  l.event_slug,
  l.status,
  l.platform,
  l.embed_url,
  l.external_url,
  l.backup_url,
  l.scheduled_start,
  l.actual_start,
  l.end_time,
  l.recording_url,
  l.backup_message,
  l.poster_url
from public.livestreams l
where l.publication_state = 'published';

grant select on public.public_livestreams to anon, authenticated;
