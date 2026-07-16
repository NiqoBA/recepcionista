-- Pinned property continuity for multi-turn follow-ups
alter table public.conversations
  add column if not exists pinned_context jsonb not null
    default '{"items":[],"pinned_at_user_turn":null}'::jsonb,
  add column if not exists user_turn_count integer not null default 0;

comment on column public.conversations.pinned_context is
  'Last referenced fichas: { items: [{source_url,title,chunk_ids}], pinned_at_user_turn: int|null }. Cleared when age > 3 user turns without re-citation.';

comment on column public.conversations.user_turn_count is
  'Count of user messages; used to expire pinned_context.';
