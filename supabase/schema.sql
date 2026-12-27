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
      'nights', r.units, 'free', v_free, 'paid', v_paid, 'free_dates', v_dates,
      'payment_status', r.payment_status,
      -- o valor só vai para o link público enquanto há cobrança em aberto
      'charge_cents', case when r.payment_status = 'open' then r.amount_cents end,
      -- quanto já entrou pelo Mercado Pago (o cliente pode pagar metade e depois o resto)
      'received_cents', (select coalesce(sum(pg.amount_cents - pg.refunded_cents), 0)
                           from payments pg where pg.stay_id = r.id and pg.status = 'approved')) || '[]'::jsonb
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

-- ===== Financeiro (também em supabase/migrations/2026-12-27_financeiro.sql) =====

-- Valor da diária (em centavos), usado pela calculadora ao registrar a hospedagem. 0 = não definido.
alter table settings add column if not exists daily_rate_cents int not null default 0;
do $$ begin
  alter table settings add constraint settings_daily_rate_ok check (daily_rate_cents between 0 and 10000000);
exception when duplicate_object then null; end $$;

-- Valor cobrado na hospedagem (em centavos). Fica gravado: é o que entra no Financeiro.
-- null = hospedagem antiga, registrada antes da calculadora (dá para preencher no histórico).
alter table stays add column if not exists amount_cents int;
do $$ begin
  alter table stays add constraint stays_amount_ok check (amount_cents is null or amount_cents between 0 and 100000000);
exception when duplicate_object then null; end $$;

-- Resumos do financeiro do app Petlove (lidos de prints ou digitados).
-- Um por período: mês (month 1..12) ou ano inteiro (month = 0). Importar de novo o mesmo período substitui.
create table if not exists petlove_reports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  period_kind text not null check (period_kind in ('month', 'year')),
  year int not null check (year between 2000 and 2100),
  month int not null default 0,
  net_cents int not null check (net_cents between 0 and 1000000000),          -- quanto recebi (líquido)
  gross_cents int check (gross_cents is null or gross_cents between 0 and 1000000000), -- valor bruto, se aparecer
  fees_cents int check (fees_cents is null or fees_cents between 0 and 1000000000),    -- taxas do Petlove, se aparecer
  services_count int check (services_count is null or services_count between 0 and 100000),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((period_kind = 'year' and month = 0) or (period_kind = 'month' and month between 1 and 12)),
  unique (owner_id, period_kind, year, month)
);

revoke all on table petlove_reports from anon;
alter table petlove_reports enable row level security;
drop policy if exists owner_all on petlove_reports;
create policy owner_all on petlove_reports for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- Reservas do Petlove, uma por print da tela "Detalhes" (Reservas → reserva → Detalhes).
-- O financeiro do Petlove só mostra o "Total recebido até hoje"; é a reserva que diz o mês e quanto entra.
-- O código da reserva (#ABC123) evita contar duas vezes: importar de novo a mesma reserva substitui.
create table if not exists petlove_bookings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  code text not null check (length(code) between 1 and 40),
  check_in date not null,            -- entra no mês da entrada, como as hospedagens do app
  nights int check (nights is null or nights between 0 and 365),
  pets_count int check (pets_count is null or pets_count between 1 and 20),
  gross_cents int check (gross_cents is null or gross_cents between 0 and 100000000), -- "Total da hospedagem"
  net_cents int not null check (net_cents between 0 and 100000000),                   -- "Total a receber"
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, code)
);

revoke all on table petlove_bookings from anon;
alter table petlove_bookings enable row level security;
drop policy if exists owner_all on petlove_bookings;
create policy owner_all on petlove_bookings for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- ===== Pagamentos (também em supabase/migrations/2026-12-27_pagamentos.sql) =====

-- Situação do pagamento da hospedagem:
--   none = sem cobrança pelo app (padrão, vale para todas as hospedagens antigas)
--   open = o cliente vê o botão "Pagar" no cartão dele
--   paid = paga (pelo Mercado Pago ou marcada à mão pelo cuidador)
alter table stays add column if not exists payment_status text not null default 'none';
alter table stays add column if not exists paid_at timestamptz;
alter table stays add column if not exists paid_via text;
do $$ begin
  alter table stays add constraint stays_payment_status_ok check (payment_status in ('none', 'open', 'paid'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table stays add constraint stays_paid_via_ok check (paid_via is null or paid_via in ('manual', 'mercado_pago'));
exception when duplicate_object then null; end $$;
do $$ begin
  -- só dá para cobrar uma hospedagem com valor
  alter table stays add constraint stays_open_needs_amount check (payment_status <> 'open' or coalesce(amount_cents, 0) > 0);
exception when duplicate_object then null; end $$;

-- Pagamentos do Mercado Pago (um por pagamento de lá). Só o servidor grava; o cuidador só lê os dele.
-- Não guarda dados do pagador nem do cartão.
create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  stay_id uuid references stays(id) on delete set null, -- apagar a hospedagem não apaga o registro do pagamento
  mp_payment_id text not null unique,
  status text not null,                                 -- approved, pending, rejected, refunded...
  method text,                                          -- bank_transfer (Pix), credit_card, debit_card...
  amount_cents int not null check (amount_cents >= 0),
  refunded_cents int not null default 0 check (refunded_cents >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payments_stay_idx on payments(stay_id);
revoke all on table payments from anon, authenticated;
grant select on table payments to authenticated;
alter table payments enable row level security;
drop policy if exists owner_read on payments;
create policy owner_read on payments for select to authenticated using (owner_id = auth.uid());

-- Grava o que o Mercado Pago informou e atualiza a hospedagem. Pode ser chamada várias vezes com o mesmo pagamento.
-- O cliente pode pagar tudo ou 50% + 50%: os aprovados somam, e só o valor INTEIRO marca como paga.
create or replace function record_payment(
  p_payment_id text, p_stay_id uuid, p_status text, p_method text, p_amount_cents int, p_refunded_cents int)
returns text language plpgsql security definer set search_path = public as $$
declare
  s stays;
  v_net bigint;
begin
  select * into s from stays where id = p_stay_id for update;
  if not found then return 'unknown'; end if;

  insert into payments (owner_id, stay_id, mp_payment_id, status, method, amount_cents, refunded_cents)
  values (s.owner_id, s.id, p_payment_id, p_status, p_method, p_amount_cents, coalesce(p_refunded_cents, 0))
  on conflict (mp_payment_id) do update
    set status = excluded.status, method = excluded.method, amount_cents = excluded.amount_cents,
        refunded_cents = excluded.refunded_cents, updated_at = now()
    where payments.stay_id = excluded.stay_id;

  select coalesce(sum(amount_cents - refunded_cents), 0) into v_net
    from payments where stay_id = s.id and status = 'approved';

  if s.payment_status <> 'paid' and s.amount_cents > 0 and v_net >= s.amount_cents then
    update stays set payment_status = 'paid', paid_at = now(), paid_via = 'mercado_pago' where id = s.id;
    return 'paid';
  end if;
  -- estorno de um pagamento: deixa de estar paga, sem cobrar de novo sozinho (o cuidador decide)
  if s.payment_status = 'paid' and s.paid_via = 'mercado_pago' and v_net < s.amount_cents
     and p_status in ('refunded', 'charged_back') then
    update stays set payment_status = 'none', paid_at = null, paid_via = null where id = s.id;
    return 'none';
  end if;
  return s.payment_status;
end $$;
revoke all on function record_payment(text, uuid, text, text, int, int) from public, anon, authenticated;
grant execute on function record_payment(text, uuid, text, text, int, int) to service_role;
