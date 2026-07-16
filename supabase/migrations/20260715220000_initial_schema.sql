-- Initial schema: multi-tenant AI chat receptionist
-- Extensions, tables, indexes (incl. HNSW), RLS, and RAG helper RPC

create extension if not exists vector with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type public.site_vertical as enum ('real_estate', 'hotel');

create type public.crawl_status as enum (
  'pending',
  'crawling',
  'completed',
  'failed'
);

create type public.conversation_status as enum (
  'active',
  'handed_off',
  'closed'
);

create type public.message_role as enum ('user', 'assistant', 'system');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  plan text not null default 'free',
  message_count integer not null default 0,
  message_limit integer not null default 500,
  created_at timestamptz not null default now(),
  constraint tenants_message_count_nonneg check (message_count >= 0),
  constraint tenants_message_limit_positive check (message_limit > 0)
);

create table public.sites (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  url text not null,
  vertical public.site_vertical not null,
  crawl_status public.crawl_status not null default 'pending',
  last_crawled_at timestamptz,
  created_at timestamptz not null default now(),
  constraint sites_url_unique unique (tenant_id, url)
);

create table public.chunks (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites (id) on delete cascade,
  content text not null,
  embedding extensions.vector(1536),
  source_url text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint chunks_content_not_empty check (length(trim(content)) > 0)
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  session_id text not null,
  visitor_meta jsonb not null default '{}'::jsonb,
  status public.conversation_status not null default 'active',
  created_at timestamptz not null default now(),
  constraint conversations_session_unique unique (tenant_id, session_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  role public.message_role not null,
  content text not null,
  created_at timestamptz not null default now(),
  constraint messages_content_not_empty check (length(trim(content)) > 0)
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  name text,
  email text,
  phone text,
  captured_at timestamptz not null default now(),
  notes text,
  constraint leads_has_contact check (
    name is not null or email is not null or phone is not null
  )
);

-- ---------------------------------------------------------------------------
-- Indexes (FK / filter columns)
-- ---------------------------------------------------------------------------

create index sites_tenant_id_idx on public.sites (tenant_id);
create index sites_crawl_status_idx on public.sites (crawl_status);

create index chunks_site_id_idx on public.chunks (site_id);
create index chunks_metadata_gin_idx on public.chunks using gin (metadata);

create index conversations_tenant_id_idx on public.conversations (tenant_id);
create index conversations_status_idx on public.conversations (status);

create index messages_conversation_id_idx on public.messages (conversation_id);
create index messages_created_at_idx on public.messages (conversation_id, created_at);

create index leads_conversation_id_idx on public.leads (conversation_id);
create index leads_captured_at_idx on public.leads (captured_at desc);

-- HNSW for semantic retrieval (cosine). Better than IVFFlat for growing datasets.
create index chunks_embedding_hnsw_idx on public.chunks
  using hnsw (embedding extensions.vector_cosine_ops)
  with (m = 16, ef_construction = 64);

-- ---------------------------------------------------------------------------
-- Helper: tenant_id from JWT (dashboard users later)
-- service_role bypasses RLS; anon/authenticated use these policies.
-- ---------------------------------------------------------------------------

create or replace function public.current_tenant_id()
returns uuid
language sql
stable
as $$
  select nullif(auth.jwt() ->> 'tenant_id', '')::uuid;
$$;

-- ---------------------------------------------------------------------------
-- RAG retrieval RPC (called with service_role from chat engine)
-- ---------------------------------------------------------------------------

create or replace function public.match_chunks(
  query_embedding extensions.vector(1536),
  match_site_id uuid,
  match_count integer default 8,
  match_threshold float default 0.7,
  filter_metadata jsonb default '{}'::jsonb
)
returns table (
  id uuid,
  content text,
  source_url text,
  metadata jsonb,
  similarity float
)
language sql
stable
as $$
  select
    c.id,
    c.content,
    c.source_url,
    c.metadata,
    (1 - (c.embedding <=> query_embedding))::float as similarity
  from public.chunks c
  where c.site_id = match_site_id
    and c.embedding is not null
    and (1 - (c.embedding <=> query_embedding)) >= match_threshold
    and (
      filter_metadata = '{}'::jsonb
      or c.metadata @> filter_metadata
    )
  order by c.embedding <=> query_embedding
  limit greatest(match_count, 1);
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.tenants enable row level security;
alter table public.sites enable row level security;
alter table public.chunks enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.leads enable row level security;

-- tenants: only own row
create policy tenants_select_own on public.tenants
  for select to authenticated
  using (id = public.current_tenant_id());

create policy tenants_update_own on public.tenants
  for update to authenticated
  using (id = public.current_tenant_id())
  with check (id = public.current_tenant_id());

-- sites
create policy sites_select_own on public.sites
  for select to authenticated
  using (tenant_id = public.current_tenant_id());

create policy sites_insert_own on public.sites
  for insert to authenticated
  with check (tenant_id = public.current_tenant_id());

create policy sites_update_own on public.sites
  for update to authenticated
  using (tenant_id = public.current_tenant_id())
  with check (tenant_id = public.current_tenant_id());

create policy sites_delete_own on public.sites
  for delete to authenticated
  using (tenant_id = public.current_tenant_id());

-- chunks: via parent site tenant
create policy chunks_select_own on public.chunks
  for select to authenticated
  using (
    exists (
      select 1 from public.sites s
      where s.id = chunks.site_id
        and s.tenant_id = public.current_tenant_id()
    )
  );

create policy chunks_insert_own on public.chunks
  for insert to authenticated
  with check (
    exists (
      select 1 from public.sites s
      where s.id = chunks.site_id
        and s.tenant_id = public.current_tenant_id()
    )
  );

create policy chunks_update_own on public.chunks
  for update to authenticated
  using (
    exists (
      select 1 from public.sites s
      where s.id = chunks.site_id
        and s.tenant_id = public.current_tenant_id()
    )
  )
  with check (
    exists (
      select 1 from public.sites s
      where s.id = chunks.site_id
        and s.tenant_id = public.current_tenant_id()
    )
  );

create policy chunks_delete_own on public.chunks
  for delete to authenticated
  using (
    exists (
      select 1 from public.sites s
      where s.id = chunks.site_id
        and s.tenant_id = public.current_tenant_id()
    )
  );

-- conversations
create policy conversations_select_own on public.conversations
  for select to authenticated
  using (tenant_id = public.current_tenant_id());

create policy conversations_insert_own on public.conversations
  for insert to authenticated
  with check (tenant_id = public.current_tenant_id());

create policy conversations_update_own on public.conversations
  for update to authenticated
  using (tenant_id = public.current_tenant_id())
  with check (tenant_id = public.current_tenant_id());

create policy conversations_delete_own on public.conversations
  for delete to authenticated
  using (tenant_id = public.current_tenant_id());

-- messages: via parent conversation tenant
create policy messages_select_own on public.messages
  for select to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and c.tenant_id = public.current_tenant_id()
    )
  );

create policy messages_insert_own on public.messages
  for insert to authenticated
  with check (
    exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and c.tenant_id = public.current_tenant_id()
    )
  );

create policy messages_delete_own on public.messages
  for delete to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and c.tenant_id = public.current_tenant_id()
    )
  );

-- leads: via parent conversation tenant
create policy leads_select_own on public.leads
  for select to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = leads.conversation_id
        and c.tenant_id = public.current_tenant_id()
    )
  );

create policy leads_insert_own on public.leads
  for insert to authenticated
  with check (
    exists (
      select 1 from public.conversations c
      where c.id = leads.conversation_id
        and c.tenant_id = public.current_tenant_id()
    )
  );

create policy leads_update_own on public.leads
  for update to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = leads.conversation_id
        and c.tenant_id = public.current_tenant_id()
    )
  )
  with check (
    exists (
      select 1 from public.conversations c
      where c.id = leads.conversation_id
        and c.tenant_id = public.current_tenant_id()
    )
  );

create policy leads_delete_own on public.leads
  for delete to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = leads.conversation_id
        and c.tenant_id = public.current_tenant_id()
    )
  );

-- ---------------------------------------------------------------------------
-- Grants
-- authenticated: CRUD via RLS; anon: none (widget goes through our API)
-- match_chunks: executable by service_role / authenticated (RLS still applies)
-- ---------------------------------------------------------------------------

grant usage on schema public to authenticated, service_role;

grant select, update on public.tenants to authenticated;
grant select, insert, update, delete on public.sites to authenticated;
grant select, insert, update, delete on public.chunks to authenticated;
grant select, insert, update, delete on public.conversations to authenticated;
grant select, insert, delete on public.messages to authenticated;
grant select, insert, update, delete on public.leads to authenticated;

grant execute on function public.current_tenant_id() to authenticated, service_role;
grant execute on function public.match_chunks(
  extensions.vector,
  uuid,
  integer,
  float,
  jsonb
) to authenticated, service_role;
