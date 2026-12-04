-- Encrypted 1-on-1 chats (e2e.ts). Each account's public keys (the current one, and older ones so old
-- messages can still be opened), with its private key locked by the owner's passphrase (the server
-- can't open it). Which chats are encrypted. Which messages are.
create table if not exists e2e_keys (
  user_id text not null,
  kid text not null,
  public_key text not null,
  backup jsonb not null,
  current boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (user_id, kid)
);
create table if not exists e2e_chats (
  pair text primary key,
  on_by text,
  on_at timestamptz,
  state text not null default 'off'
);
alter table messages add column if not exists enc boolean not null default false;
