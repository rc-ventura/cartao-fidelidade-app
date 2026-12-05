-- Cartão fidelidade de hospedagem pet
-- Rode este arquivo no SQL Editor do Supabase. Pode rodar de novo sem perder dados,
-- exceto as constraints novas de stays, que só entram em tabela recém-criada.

create extension if not exists pgcrypto;
create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions; -- impede hospedagens sobrepostas

-- Configurações do programa (uma linha por cuidador)
create table if not exists settings (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  nights_per_reward int not null default 7 check (nights_per_reward > 0), -- diárias pagas antes da grátis
  -- 'pet' : cada pet conta 1 diária por noite (padrão)
  -- 'stay': a estadia conta 1 diária por noite, não importa quantos pets
  count_mode text not null default 'pet' check (count_mode in ('stay', 'pet')),
  business_name text not null default 'Hospedagem Pet',
  updated_at timestamptz not null default now()
);

create table if not exists clients (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  phone text,
  notes text,
  -- token do link público: 128 bits aleatórios, não adivinhável
  public_token text not null unique default encode(gen_random_bytes(16), 'hex'),
  created_at timestamptz not null default now()
);

create table if not exists pets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id uuid not null references clients(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  species text,
  created_at timestamptz not null default now()
);

-- Hospedagens pagas. Diárias = check_out - check_in (noites).
create table if not exists stays (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id uuid not null references clients(id) on delete cascade,
  check_in date not null,
  check_out date not null,
  pets_count int not null default 1 check (pets_count between 1 and 10),
  notes text,
  created_at timestamptz not null default now(),
  check (check_out > check_in),
  -- trava contra erro de digitação (ex.: ano errado gerando centenas de diárias)
  check (check_out - check_in <= 90),
  -- o mesmo cliente não pode ter duas hospedagens no mesmo período (evita lançar em dobro)
  constraint stays_no_overlap exclude using gist (client_id with =, daterange(check_in, check_out) with &&)
);

create index if not exists pets_client_idx on pets(client_id);
create index if not exists stays_client_idx on stays(client_id);

-- Anônimos não tocam nas tabelas (o link público usa só a função public_card).
revoke all on table settings, clients, pets, stays from anon;

-- RLS: cada cuidador só enxerga o que é dele.
alter table settings enable row level security;
alter table clients enable row level security;
alter table pets enable row level security;
alter table stays enable row level security;

do $$
declare t text;
begin
  foreach t in array array['settings','clients'] loop
    execute format('drop policy if exists owner_all on %I', t);
    execute format(
      'create policy owner_all on %I for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())', t);
  end loop;
  -- Pets e hospedagens: também exige que o cliente seja do mesmo cuidador
  foreach t in array array['pets','stays'] loop
    execute format('drop policy if exists owner_all on %I', t);
    execute format(
      'create policy owner_all on %I for all to authenticated using (owner_id = auth.uid()) '
      'with check (owner_id = auth.uid() and exists (select 1 from clients c where c.id = client_id and c.owner_id = auth.uid()))', t);
  end loop;
end $$;

-- Diárias que contam para a fidelidade em uma hospedagem
create or replace function stay_nights(s stays, mode text)
returns int language sql immutable set search_path = public as $$
  select (s.check_out - s.check_in) * case when mode = 'pet' then s.pets_count else 1 end
$$;

-- Resumo de fidelidade de um cliente (usado pelo painel e pelo link público).
-- Regra: a cada N diárias pagas, a diária seguinte é grátis, automaticamente.
-- Ciclo = N + 1 diárias; as diárias de número (N+1), 2(N+1), ... são as grátis.
-- A contagem segue a ordem das hospedagens por data de entrada.
create or replace function loyalty_summary(p_client_id uuid)
returns json language sql stable security definer set search_path = public as $$
  with c as (select * from clients where id = p_client_id),
  cfg as (
    select coalesce(s.nights_per_reward, 7) as n,
           coalesce(s.count_mode, 'pet') as mode,
           coalesce(s.business_name, 'Hospedagem Pet') as business_name
    from c left join settings s on s.owner_id = c.owner_id
  ),
  seq as (
    select st.id, st.check_in, st.check_out, st.pets_count, cfg.n, cfg.mode,
           stay_nights(st, cfg.mode) as units,
           coalesce(sum(stay_nights(st, cfg.mode)) over (
             order by st.check_in, st.created_at, st.id
             rows between unbounded preceding and 1 preceding), 0)::int as before
    from cfg, stays st where st.client_id = p_client_id
  ),
  per_stay as (
    select *, ((before + units) / (n + 1)) - (before / (n + 1)) as free from seq
  ),
  tot as (
    select coalesce(sum(units), 0)::int as units, coalesce(sum(free), 0)::int as free from per_stay
  )
  select json_build_object(
    'client_name', c.name,
    'business_name', cfg.business_name,
    'count_mode', cfg.mode,
    'nights_per_reward', cfg.n,
    'total_nights', tot.units,
    'free_total', tot.free,
    'progress', tot.units % (cfg.n + 1),
    'missing', cfg.n - tot.units % (cfg.n + 1),
    'next_is_free', tot.units % (cfg.n + 1) = cfg.n,
    'pets', coalesce((select json_agg(p.name order by p.created_at) from pets p where p.client_id = p_client_id), '[]'::json),
    'stays', coalesce((
      select json_agg(json_build_object(
        'id', ps.id, 'check_in', ps.check_in, 'check_out', ps.check_out,
        'nights', ps.units, 'free', ps.free, 'paid', ps.units - ps.free,
        -- noites em que cai a diária grátis (a diária nº k*(N+1) do cliente)
        'free_dates', coalesce((
          select json_agg(distinct ps.check_in + (
            case when ps.mode = 'pet'
                 then ceil((k * (ps.n + 1) - ps.before)::numeric / ps.pets_count)::int
                 else k * (ps.n + 1) - ps.before end - 1))
          from generate_series(ps.before / (ps.n + 1) + 1, (ps.before + ps.units) / (ps.n + 1)) k), '[]'::json))
        order by ps.check_in desc) from per_stay ps), '[]'::json)
  )
  from c, cfg, tot
$$;

-- Ninguém chama loyalty_summary direto; só pelas duas funções abaixo.
revoke all on function loyalty_summary(uuid) from public, anon, authenticated;

-- Painel: resumo de um cliente do próprio cuidador logado
create or replace function my_loyalty_summary(p_client_id uuid)
returns json language sql stable security definer set search_path = public as $$
  select loyalty_summary(id) from clients where id = p_client_id and owner_id = auth.uid()
$$;
revoke all on function my_loyalty_summary(uuid) from public, anon;
grant execute on function my_loyalty_summary(uuid) to authenticated;

-- Link público: recebe o token e devolve só o cartão daquele cliente
create or replace function public_card(p_token text)
returns json language sql stable security definer set search_path = public as $$
  select loyalty_summary(id) from clients where public_token = p_token
$$;
revoke all on function public_card(text) from public;
grant execute on function public_card(text) to anon, authenticated;

-- Painel: todos os cartões do cuidador logado (lista da tela inicial)
create or replace function my_cards()
returns json language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(
    loyalty_summary(c.id)::jsonb || jsonb_build_object('id', c.id, 'phone', c.phone)
    order by c.name), '[]'::json)
  from clients c where c.owner_id = auth.uid()
$$;
revoke all on function my_cards() from public, anon;
grant execute on function my_cards() to authenticated;
