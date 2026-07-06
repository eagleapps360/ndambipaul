alter table public.upload_sessions
  add column if not exists admin_user_id uuid references auth.users(id) on delete set null;

alter table public.upload_sessions
  drop constraint if exists upload_sessions_purpose_check;

alter table public.upload_sessions
  add constraint upload_sessions_purpose_check
  check (
    purpose in (
      'tribute',
      'tribute-edit',
      'gallery',
      'programme',
      'admin',
      'admin-media',
      'biography-image',
      'timeline-image',
      'coordinator-image',
      'programme-document',
      'livestream-poster',
      'gallery-cover'
    )
  );

alter table public.timeline_entries
  add column if not exists media_item_id uuid references public.media_items(id) on delete set null;

alter table public.coordinators
  add column if not exists photo_media_id uuid references public.media_items(id) on delete set null;

alter table public.programme_events
  add column if not exists pdf_media_id uuid references public.media_items(id) on delete set null;

alter table public.livestreams
  add column if not exists poster_media_id uuid references public.media_items(id) on delete set null;

alter table public.tribute_revisions
  add column if not exists replacement_profile_media_id uuid references public.media_items(id) on delete set null,
  add column if not exists removed_media_ids jsonb not null default '[]'::jsonb;

create index if not exists upload_sessions_admin_user_idx on public.upload_sessions(admin_user_id);
create index if not exists timeline_entries_media_item_idx on public.timeline_entries(media_item_id);
create index if not exists coordinators_photo_media_idx on public.coordinators(photo_media_id);
create index if not exists programme_events_pdf_media_idx on public.programme_events(pdf_media_id);
create index if not exists livestreams_poster_media_idx on public.livestreams(poster_media_id);
