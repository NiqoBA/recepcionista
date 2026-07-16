-- Flag per site: structured property metadata available for SQL filtering
alter table public.sites
  add column if not exists has_structured_metadata boolean not null default false;

comment on column public.sites.has_structured_metadata is
  'True when chunks carry precio_usd/barrio/dormitorios in metadata jsonb (JSON-LD ingest). Enables SQL hard-filters in match_chunks_filtered.';

-- Backfill: sites that already have structured chunks
update public.sites s
set has_structured_metadata = true
where exists (
  select 1
  from public.chunks c
  where c.site_id = s.id
    and c.metadata ? 'precio_usd'
    and nullif(c.metadata->>'precio_usd', '') is not null
  limit 1
);

-- Hybrid RAG: semantic rank + optional SQL filters on structured metadata
create or replace function public.match_chunks_filtered(
  query_embedding extensions.vector(1536),
  match_site_id uuid,
  match_count integer default 8,
  match_threshold float default 0.25,
  filter_barrio text default null,
  filter_dormitorios integer default null,
  filter_precio_min numeric default null,
  filter_precio_max numeric default null,
  filter_operacion text default null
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
      filter_barrio is null
      or lower(
        translate(
          coalesce(c.metadata->>'barrio', ''),
          'áéíóúüñÁÉÍÓÚÜÑ',
          'aeiouunAEIOUUN'
        )
      ) like '%' || lower(
        translate(filter_barrio, 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN')
      ) || '%'
    )
    and (
      filter_dormitorios is null
      or (
        (c.metadata->>'dormitorios') ~ '^[0-9]+$'
        and (c.metadata->>'dormitorios')::int = filter_dormitorios
      )
      or (
        filter_dormitorios = 0
        and (
          (c.metadata->>'dormitorios') = '0'
          or lower(coalesce(c.metadata->>'title', c.content)) like '%monoambiente%'
        )
      )
    )
    and (
      filter_precio_min is null
      or (
        (c.metadata->>'precio_usd') ~ '^[0-9]+(\.[0-9]+)?$'
        and (c.metadata->>'precio_usd')::numeric >= filter_precio_min
      )
    )
    and (
      filter_precio_max is null
      or (
        (c.metadata->>'precio_usd') ~ '^[0-9]+(\.[0-9]+)?$'
        and (c.metadata->>'precio_usd')::numeric <= filter_precio_max
      )
    )
    and (
      filter_operacion is null
      or lower(coalesce(c.metadata->>'tipo_operacion', '')) = lower(filter_operacion)
    )
  order by c.embedding <=> query_embedding
  limit greatest(match_count, 1);
$$;

grant execute on function public.match_chunks_filtered(
  extensions.vector,
  uuid,
  integer,
  float,
  text,
  integer,
  numeric,
  numeric,
  text
) to service_role, authenticated;
