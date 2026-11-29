-- Apply to the Supabase project used by the customer portal.
-- Stores immutable, authenticated confirmations that a client reviewed a specific PDF contract.
-- This record is not an electronic signature and does not execute the contract.

create table if not exists public.client_document_review_acknowledgements (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.project_documents(id) on delete restrict,
  project_id uuid not null references public.projects(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  account_email text not null,
  document_title text not null,
  document_file_name text not null,
  document_sha256 char(64) not null check (document_sha256 ~ '^[0-9a-f]{64}$'),
  acknowledgement_text text not null check (char_length(trim(acknowledgement_text)) between 20 and 1000),
  acknowledged_at timestamptz not null default now(),
  user_agent text not null default '',
  unique (document_id, user_id)
);

create index if not exists client_document_review_ack_user_project_idx
  on public.client_document_review_acknowledgements (user_id, project_id, acknowledged_at desc);

create or replace function public.prevent_client_document_review_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Confirmações de leitura registradas não podem ser alteradas ou apagadas.'
    using errcode = '42501';
end;
$$;

drop trigger if exists client_document_review_ack_immutable
  on public.client_document_review_acknowledgements;
create trigger client_document_review_ack_immutable
  before update or delete on public.client_document_review_acknowledgements
  for each row execute function public.prevent_client_document_review_mutation();

revoke all on function public.prevent_client_document_review_mutation() from public, anon, authenticated;

alter table public.client_document_review_acknowledgements enable row level security;
revoke all on public.client_document_review_acknowledgements from anon, authenticated;
grant select on public.client_document_review_acknowledgements to authenticated;
grant all on public.client_document_review_acknowledgements to service_role;

drop policy if exists "clients read own contract review acknowledgements"
  on public.client_document_review_acknowledgements;
create policy "clients read own contract review acknowledgements"
  on public.client_document_review_acknowledgements for select to authenticated
  using (user_id = (select auth.uid()));
