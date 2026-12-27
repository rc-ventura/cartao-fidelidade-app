-- Migração: calculadora de preço + aba Financeiro + resumos importados do Petlove.
-- Só ACRESCENTA (colunas novas e uma tabela nova). Não apaga nem muda dados. Pode rodar mais de uma vez.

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
