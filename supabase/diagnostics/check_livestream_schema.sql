-- Run this in the Supabase SQL Editor to inspect the livestream schema safely.
-- It is SQL, not a bash script.

select
  column_name,
  data_type
from information_schema.columns
where table_schema = 'public'
  and table_name = 'livestreams'
order by ordinal_position;
