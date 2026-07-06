update public.livestreams
set
  publication_state = 'archived',
  updated_at = now()
where (
  coalesce(lower(event_slug), '') = 'wake-service-camp-fire'
  or lower(slug) like 'wake%'
  or lower(title) like '%wake%'
)
and publication_state <> 'archived';

update public.programme_events
set
  livestream_id = null,
  updated_at = now()
where livestream_id in (
  select id
  from public.livestreams
  where coalesce(lower(event_slug), '') = 'wake-service-camp-fire'
    or lower(slug) like 'wake%'
    or lower(title) like '%wake%'
);
