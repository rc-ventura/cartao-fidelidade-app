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
-- Regra: a cada N diárias PAGAS vira 1 diária grátis, guardada como saldo (acumula, sem validade).
-- O saldo só é usado na PRÓXIMA hospedagem (abate as primeiras diárias); nunca na mesma em que foi ganho.
-- Ex.: 10 diárias numa hospedagem = saldo 1 + contador 3/7. A ordem segue a data de entrada.
create or replace function loyalty_summary(p_client_id uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_name text; v_owner uuid;
  v_n int; v_mode text; v_biz text;
  r record;
  v_progress int := 0; v_credits int := 0; v_earned int := 0; v_total int := 0;
  v_free int; v_paid int; v_dates json;
  v_stays jsonb := '[]'::jsonb;
begin
  select name, owner_id into v_name, v_owner from clients where id = p_client_id;
  if not found then return null; end if;
  select coalesce(s.nights_per_reward, 7), coalesce(s.count_mode, 'pet'), coalesce(s.business_name, 'Hospedagem Pet')
    into v_n, v_mode, v_biz
    from (select 1) x left join settings s on s.owner_id = v_owner;

  for r in
    select st.*, stay_nights(st, v_mode) as units
    from stays st where st.client_id = p_client_id
    order by st.check_in, st.created_at, st.id
  loop
    -- saldo de grátis anterior abate esta hospedagem (as primeiras diárias)
    v_free := least(v_credits, r.units);
    v_paid := r.units - v_free;
    v_credits := v_credits - v_free;
    -- diárias pagas enchem o contador; cada N viram uma grátis para a PRÓXIMA hospedagem
    v_progress := v_progress + v_paid;
    v_earned := v_earned + v_progress / v_n;
    v_credits := v_credits + v_progress / v_n;
    v_progress := v_progress % v_n;
    v_total := v_total + r.units;

    select coalesce(json_agg(distinct r.check_in + (
             case when v_mode = 'pet' then ceil(k::numeric / r.pets_count)::int else k end - 1)), '[]'::json)
      into v_dates from generate_series(1, v_free) k;

    v_stays := jsonb_build_object(
      'id', r.id, 'check_in', r.check_in, 'check_out', r.check_out,
      'nights', r.units, 'free', v_free, 'paid', v_paid, 'free_dates', v_dates) || '[]'::jsonb
      || v_stays;  -- mais recente primeiro
  end loop;

  return json_build_object(
    'client_name', v_name,
    'business_name', v_biz,
    'count_mode', v_mode,
    'nights_per_reward', v_n,
    'total_nights', v_total,
    'free_total', v_earned,
    'credits', v_credits,
    'progress', v_progress,
    'missing', v_n - v_progress,
    'next_is_free', v_credits > 0,
    'pets', coalesce((select json_agg(p.name order by p.created_at) from pets p where p.client_id = p_client_id), '[]'::json),
    'stays', v_stays::json
  );
end $$;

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
