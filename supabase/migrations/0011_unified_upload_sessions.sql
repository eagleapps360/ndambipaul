create extension if not exists pgcrypto;

create table if not exists public.upload_sessions (
  id uuid primary key default gen_random_uuid(),
  purpose text not null check (purpose in ('tribute', 'gallery', 'programme', 'admin')),
  token_hash text not null unique,
  ip_hash text,
  user_agent_hash text,
  max_files integer not null default 8,
  max_total_bytes bigint not null default 0,
  uploaded_file_count integer not null default 0,
  uploaded_total_bytes bigint not null default 0,
  expires_at timestamptz not null,
  finalised_at timestamptz,
  revoked_at timestamptz,
  cleanup_started_at timestamptz,
  cleanup_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists upload_sessions_purpose_expires_idx on public.upload_sessions(purpose, expires_at);
create index if not exists upload_sessions_finalised_idx on public.upload_sessions(finalised_at, revoked_at);

alter table public.upload_sessions enable row level security;

drop policy if exists "admins manage upload sessions" on public.upload_sessions;
create policy "admins manage upload sessions" on public.upload_sessions
  for all using (public.has_admin_role(array['owner', 'administrator', 'moderator', 'content_editor']))
  with check (public.has_admin_role(array['owner', 'administrator', 'moderator', 'content_editor']));

alter table public.media_items
  add column if not exists original_file_name text,
  add column if not exists media_role text not null default 'gallery' check (media_role in ('gallery', 'profile', 'attachment', 'document', 'poster', 'cover', 'timeline', 'biography', 'coordinator')),
  add column if not exists associated_entity_type text,
  add column if not exists associated_entity_id uuid,
  add column if not exists upload_session_id uuid references public.upload_sessions(id) on delete set null;

create index if not exists media_items_upload_session_idx on public.media_items(upload_session_id);
create index if not exists media_items_associated_entity_idx on public.media_items(associated_entity_type, associated_entity_id);

alter table public.tribute_media
  add column if not exists storage_driver text,
  add column if not exists private_path text,
  add column if not exists public_path text,
  add column if not exists public_url text,
  add column if not exists upload_session_id uuid references public.upload_sessions(id) on delete set null,
  add column if not exists media_role text not null default 'attachment' check (media_role in ('profile', 'attachment')),
  add column if not exists original_file_name text;

alter table public.tribute_revisions
  add column if not exists upload_session_id uuid references public.upload_sessions(id) on delete set null;

alter table public.tribute_revision_media
  add column if not exists storage_driver text,
  add column if not exists private_path text,
  add column if not exists upload_session_id uuid references public.upload_sessions(id) on delete set null,
  add column if not exists media_role text not null default 'attachment' check (media_role in ('profile', 'attachment')),
  add column if not exists original_file_name text;
