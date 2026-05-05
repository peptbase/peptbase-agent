create extension if not exists "uuid-ossp";

create table if not exists public.peptides (
  id uuid primary key default uuid_generate_v4(),
  slug text not null unique,
  name text not null,
  category text not null,
  summary text not null,
  mechanism_of_action text not null,
  research_context text not null,
  use_cases text[] not null default '{}',
  safety_notes text not null,
  dosing_notes text not null,
  evidence_level text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.citations (
  id uuid primary key default uuid_generate_v4(),
  peptide_id uuid not null references public.peptides(id) on delete cascade,
  title text not null,
  authors text,
  journal text,
  year int,
  url text,
  doi text,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists peptides_slug_idx on public.peptides(slug);
create index if not exists citations_peptide_id_idx on public.citations(peptide_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_peptides_updated_at on public.peptides;

create trigger set_peptides_updated_at
before update on public.peptides
for each row
execute function public.set_updated_at();

alter table public.peptides enable row level security;
alter table public.citations enable row level security;

drop policy if exists "Public read peptides" on public.peptides;
drop policy if exists "Public read citations" on public.citations;

create policy "Public read peptides"
on public.peptides
for select
using (true);

create policy "Public read citations"
on public.citations
for select
using (true);
