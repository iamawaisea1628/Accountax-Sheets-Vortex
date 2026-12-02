-- Accountax – block duplicate CSV imports.
-- Paste this whole file into Supabase > SQL Editor > Run. Safe to run more than once.
--
-- Every row the CSV import adds gets a fingerprint (import_fp). The unique index
-- below makes the database refuse the same imported row twice, even if the Import
-- button is pressed twice or two people import the same file at the same time.
-- Rows typed in by hand keep import_fp empty and are not affected.

alter table public.entries add column if not exists import_fp text;

create unique index if not exists entries_import_fp_key on public.entries (import_fp);

-- Speeds up the "already in the sheet?" check the import page runs before importing.
create index if not exists entries_type_date_acct_idx on public.entries (entry_type, entry_date, account_name);
