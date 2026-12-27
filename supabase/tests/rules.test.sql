-- Bateria de testes do banco: regra de fidelidade, travas de dados e segurança.
-- Tudo roda dentro de uma transação que termina em ROLLBACK: não deixa nada no banco.
-- Rode com: npm run test:db   (veja scripts/test-db.sh)
\set ON_ERROR_STOP 1
\pset format unaligned
\pset tuples_only on
begin;

create schema t;
grant usage on schema t to public;
create table t.results (n serial, name text, ok boolean, detail text);
grant all on t.results to public;
grant usage on all sequences in schema t to public;

create function t.eq(p_name text, got anyelement, want anyelement) returns void language plpgsql as $$
begin
  insert into t.results (name, ok, detail) values (p_name, got is not distinct from want,
    case when got is not distinct from want then null else format('esperado %s, veio %s', want, got) end);
end $$;

-- Espera que o comando falhe com um SQLSTATE que comece com p_state
create function t.throws(p_name text, p_sql text, p_state text) returns void language plpgsql as $$
declare got text := 'nenhum erro';
begin
  begin execute p_sql; exception when others then got := sqlstate; end;
  insert into t.results (name, ok, detail) values (p_name, got like p_state || '%',
    case when got like p_state || '%' then null else format('esperado erro %s, veio %s', p_state, got) end);
end $$;

create function t.login(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function t.anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'anon', true);
end $$;
create function t.admin() returns void language plpgsql as $$
begin perform set_config('role', 'none', true); end $$;
grant execute on all functions in schema t to public;

-- Cria uma hospedagem e devolve o resumo do cliente
create function t.stay(p_client uuid, p_in date, p_out date, p_pets int default 1) returns void language sql as $$
  insert into stays (client_id, check_in, check_out, pets_count) values (p_client, p_in, p_out, p_pets) $$;
create function t.sum(p_client uuid) returns jsonb language sql as $$ select my_loyalty_summary(p_client)::jsonb $$;
grant execute on all functions in schema t to public;

-- ===== Personagens =====
\set rafael '''11111111-1111-1111-1111-111111111111'''
\set intruso '''22222222-2222-2222-2222-222222222222'''
\set ana '''aaaaaaaa-0000-0000-0000-00000000000a'''
\set bia '''bbbbbbbb-0000-0000-0000-00000000000b'''
\set alheio '''cccccccc-0000-0000-0000-00000000000c'''
insert into auth.users (id) values (:rafael), (:intruso);

select t.login(:rafael);
insert into clients (id, name, phone, notes) values
  (:ana, 'Ana Souza', '11 98765-4321', 'segredo-interno'),
  (:bia, 'Bia Lima', null, null);
insert into pets (client_id, name) values (:ana, 'Thor'), (:ana, 'Mel');
select t.admin();
insert into clients (id, owner_id, name) values (:alheio, :intruso, 'Cliente do intruso');

-- ===== 1. Cliente novo =====
select t.login(:rafael);
select t.eq('cliente sem hospedagem: 0 diárias', t.sum(:ana)->>'total_nights', '0');
select t.eq('cliente sem hospedagem: faltam 7', t.sum(:ana)->>'missing', '7');
select t.eq('cliente sem hospedagem: próxima não é grátis', t.sum(:ana)->>'next_is_free', 'false');
select t.eq('cliente sem hospedagem: histórico vazio', jsonb_array_length(t.sum(:ana)->'stays'), 0);
select t.eq('padrão sem Ajustes: por pet', t.sum(:ana)->>'count_mode', 'pet');
select t.eq('padrão sem Ajustes: 7 diárias pagas', t.sum(:ana)->>'nights_per_reward', '7');
select t.eq('token do link tem 32 hex', (select public_token ~ '^[0-9a-f]{32}$' from clients where id = :ana), true);
select t.eq('tokens são únicos entre clientes', (select count(distinct public_token) from clients), 2::bigint);

-- ===== 2. Regra do ciclo (por pet, N=7): 1 pet, uma única hospedagem =====
-- A cada 7 diárias pagas vira 1 grátis em SALDO (nunca sai na mesma hospedagem).
-- Cada linha: noites -> (earned = grátis ganhas, credits = saldo, prog = contador 0..6, miss, next)
select t.admin();
create function t.cycle(p_nights int) returns jsonb language plpgsql as $$
declare c uuid := gen_random_uuid(); r jsonb;
begin
  insert into clients (id, name) values (c, 'ciclo ' || p_nights);
  if p_nights > 0 then
    insert into stays (client_id, check_in, check_out, pets_count) values (c, '2026-01-01', date '2026-01-01' + p_nights, 1);
  end if;
  r := my_loyalty_summary(c)::jsonb;
  return jsonb_build_object('earned', r->'free_total', 'credits', r->'credits', 'prog', r->'progress', 'miss', r->'missing', 'next', r->'next_is_free');
end $$;
grant execute on function t.cycle(int) to public;
select t.login(:rafael);

select t.eq('1 diária',  t.cycle(1),  '{"earned":0,"credits":0,"prog":1,"miss":6,"next":false}'::jsonb);
select t.eq('6 diárias', t.cycle(6),  '{"earned":0,"credits":0,"prog":6,"miss":1,"next":false}'::jsonb);
select t.eq('7 diárias: ganha 1 grátis em saldo, contador zera', t.cycle(7), '{"earned":1,"credits":1,"prog":0,"miss":7,"next":true}'::jsonb);
select t.eq('8 diárias: saldo 1 + contador 1', t.cycle(8), '{"earned":1,"credits":1,"prog":1,"miss":6,"next":true}'::jsonb);
select t.eq('10 diárias: saldo 1 + contador 3', t.cycle(10), '{"earned":1,"credits":1,"prog":3,"miss":4,"next":true}'::jsonb);
select t.eq('14 diárias: saldo acumula 2', t.cycle(14), '{"earned":2,"credits":2,"prog":0,"miss":7,"next":true}'::jsonb);
select t.eq('24 diárias: saldo 3 + contador 3', t.cycle(24), '{"earned":3,"credits":3,"prog":3,"miss":4,"next":true}'::jsonb);

-- ===== 3. Por pet vs por estadia; saldo é usado na próxima hospedagem =====
select t.stay(:ana, '2026-10-01', '2026-10-04', 2);  -- 3 noites x 2 pets = 6
select t.eq('por pet: 3 noites x 2 pets = 6', t.sum(:ana)->>'total_nights', '6');
select t.eq('por pet: faltam 1', t.sum(:ana)->>'missing', '1');
select t.stay(:ana, '2026-11-10', '2026-11-11', 2);  -- +2 = 8
select t.eq('por pet: 8 diárias pagas => 1 grátis no saldo', t.sum(:ana)->>'credits', '1');
select t.eq('por pet: contador em 1', t.sum(:ana)->>'progress', '1');
select t.eq('a grátis ganha NÃO sai na mesma hospedagem',
  (t.sum(:ana)->'stays'->0)::jsonb - 'id' - 'payment_status' - 'charge_cents' - 'received_cents', '{"check_in":"2026-11-10","check_out":"2026-11-11","nights":2,"free":0,"paid":2,"free_dates":[]}'::jsonb);
select t.eq('histórico vem do mais novo para o mais antigo', (t.sum(:ana)->'stays'->0->>'check_in'), '2026-11-10');

insert into settings (owner_id, count_mode) values (auth.uid(), 'stay');
select t.eq('por estadia: 1 noite + 3 noites = 4 diárias (pets não multiplicam)', t.sum(:ana)->>'total_nights', '4');
select t.eq('por estadia: sem grátis ainda', t.sum(:ana)->>'free_total', '0');
update settings set count_mode = 'pet' where owner_id = auth.uid();
select t.eq('voltar para por pet recalcula o histórico', t.sum(:ana)->>'total_nights', '8');

-- Próxima hospedagem (2 pets, 2 noites = 4 diárias): o saldo abate a 1ª diária
select t.stay(:ana, '2026-11-20', '2026-11-22', 2);
select t.eq('próxima hospedagem usa o saldo: 1 grátis + 3 pagas',
  (t.sum(:ana)->'stays'->0)::jsonb - 'id' - 'payment_status' - 'charge_cents' - 'received_cents', '{"check_in":"2026-11-20","check_out":"2026-11-22","nights":4,"free":1,"paid":3,"free_dates":["2026-11-20"]}'::jsonb);
select t.eq('saldo gasto: zerou', t.sum(:ana)->>'credits', '0');
select t.eq('contador segue com as pagas (1 + 3)', t.sum(:ana)->>'progress', '4');
select t.eq('hospedagem anterior não muda', ((t.sum(:ana)->'stays'->1)::jsonb)->'free_dates', '[]'::jsonb);

-- ===== 4. Estadia longa: ganha saldo, não gasta =====
select t.stay(:ana, '2026-12-01', '2026-12-21', 1);  -- +20 pagas
select t.eq('estadia longa: 24 pagas => 3 grátis no saldo', t.sum(:ana)->>'credits', '3');
select t.eq('estadia longa: contador em 3', t.sum(:ana)->>'progress', '3');
select t.eq('estadia longa: total de ganhas = 4', t.sum(:ana)->>'free_total', '4');
select t.eq('estadia longa: nenhuma grátis dentro dela', (t.sum(:ana)->'stays'->0->>'free')::int, 0);

-- ===== 5. Ordem e correções =====
select t.stay(:ana, '2026-01-01', '2026-01-02', 1);   -- lançada depois, mas é a mais antiga
select t.eq('hospedagem antiga lançada depois entra na ordem certa', t.sum(:ana)->>'total_nights', '33');
select t.eq('...e o saldo é recalculado pela data de entrada', t.sum(:ana)->>'credits', '3');
select t.eq('...e o contador também', t.sum(:ana)->>'progress', '4');
delete from stays where client_id = :ana and check_in = '2026-12-01';
select t.eq('apagar hospedagem recalcula (33 - 20 = 13)', t.sum(:ana)->>'total_nights', '13');
select t.eq('apagar hospedagem recalcula o saldo', t.sum(:ana)->>'credits', '0');
select t.eq('apagar hospedagem recalcula o contador', t.sum(:ana)->>'progress', '5');

-- ===== 6. Configurações =====
update settings set nights_per_reward = 3 where owner_id = auth.uid();
select t.eq('N=3: ganha uma grátis a cada 3 pagas (3 ganhas, 1 de saldo)', t.sum(:ana)->>'free_total', '3');
select t.eq('N=3: saldo restante 1', t.sum(:ana)->>'credits', '1');
select t.eq('N=3: faltam 1 no contador (2/3)', t.sum(:ana)->>'missing', '1');
update settings set nights_per_reward = 7, business_name = 'Pet da Ana' where owner_id = auth.uid();
select t.eq('nome do negócio aparece no cartão', t.sum(:ana)->>'business_name', 'Pet da Ana');
select t.throws('N=0 é recusado', 'update settings set nights_per_reward = 0', '23514');
select t.throws('modo inválido é recusado', $$update settings set count_mode = 'tudo'$$, '23514');

-- ===== 7. Travas de dados =====
select t.throws('saída igual à entrada', format('insert into stays (client_id, check_in, check_out) values (%L, %L, %L)', :ana, '2027-02-01', '2027-02-01'), '23514');
select t.throws('saída antes da entrada', format('insert into stays (client_id, check_in, check_out) values (%L, %L, %L)', :ana, '2027-02-05', '2027-02-01'), '23514');
select t.throws('mais de 90 noites', format('insert into stays (client_id, check_in, check_out) values (%L, %L, %L)', :ana, '2027-03-01', '2027-07-01'), '23514');
select t.throws('0 pets', format('insert into stays (client_id, check_in, check_out, pets_count) values (%L, %L, %L, 0)', :ana, '2027-02-01', '2027-02-03'), '23514');
select t.throws('11 pets', format('insert into stays (client_id, check_in, check_out, pets_count) values (%L, %L, %L, 11)', :ana, '2027-02-01', '2027-02-03', 11), '23514');
select t.throws('hospedagem sobreposta ao mesmo cliente', format('insert into stays (client_id, check_in, check_out) values (%L, %L, %L)', :ana, '2026-10-03', '2026-10-06'), '23P01');
select t.throws('hospedagem idêntica (lançar em dobro)', format('insert into stays (client_id, check_in, check_out) values (%L, %L, %L)', :ana, '2026-11-10', '2026-11-11'), '23P01');
select t.stay(:ana, '2026-11-11', '2026-11-12', 1);
select t.eq('estadia colada (sai dia 11, entra dia 11) é permitida', (select count(*) from stays where client_id = :ana and check_in = '2026-11-11'), 1::bigint);
select t.stay(:bia, '2026-10-01', '2026-10-04', 1);
select t.eq('outro cliente pode ter o mesmo período', (select count(*) from stays where client_id = :bia), 1::bigint);
select t.throws('nome de cliente vazio', $$insert into clients (name) values ('   ')$$, '23514');
select t.throws('nome de pet vazio', format('insert into pets (client_id, name) values (%L, %L)', :ana, ''), '23514');

-- ===== 8. Apagar cliente leva pets e hospedagens junto =====
select t.stay(:bia, '2026-12-01', '2026-12-03', 1);
insert into pets (client_id, name) values (:bia, 'Rex');
delete from clients where id = :bia;
select t.eq('apagar cliente apaga as hospedagens', (select count(*) from stays where client_id = :bia), 0::bigint);
select t.eq('apagar cliente apaga os pets', (select count(*) from pets where client_id = :bia), 0::bigint);

-- ===== 9. Link público =====
select t.admin();
select public_token as tok from clients where id = :ana \gset
select t.anon();
select t.eq('link: token certo devolve o cartão', public_card(:'tok')->>'client_name', 'Ana Souza');
select t.eq('link: mostra os pets', (public_card(:'tok')::jsonb)->'pets', '["Thor","Mel"]'::jsonb);
select t.eq('link: números batem com o painel', public_card(:'tok')->>'total_nights', '14');
select t.eq('link: não vaza o telefone', (public_card(:'tok')::jsonb)::text like '%98765%', false);
select t.eq('link: não vaza observações', (public_card(:'tok')::jsonb)::text like '%segredo-interno%', false);
select t.eq('link: não vaza o token nem o dono', (public_card(:'tok')::jsonb)::text like '%' || :'tok' || '%' or (public_card(:'tok')::jsonb)::text like '%owner%', false);
select t.eq('link: token errado devolve nada', public_card('00000000000000000000000000000000') is null, true);
select t.eq('link: token vazio devolve nada', public_card('') is null, true);
select t.eq('link: injeção de SQL no token devolve nada', public_card($$' or '1'='1$$) is null, true);
select t.eq('link: parte do token não basta', public_card(substr(:'tok', 1, 16)) is null, true);

-- ===== 10. Anônimo não toca em mais nada =====
select t.throws('anônimo não lê clients', 'select * from clients', '42501');
select t.throws('anônimo não lê pets', 'select * from pets', '42501');
select t.throws('anônimo não lê stays', 'select * from stays', '42501');
select t.throws('anônimo não lê settings', 'select * from settings', '42501');
select t.throws('anônimo não cria cliente', $$insert into clients (name) values ('x')$$, '42501');
select t.throws('anônimo não chama my_cards', 'select my_cards()', '42501');
select t.throws('anônimo não chama my_loyalty_summary', format('select my_loyalty_summary(%L)', :ana), '42501');
select t.throws('anônimo não chama loyalty_summary direto', format('select loyalty_summary(%L)', :ana), '42501');

-- ===== 11. Um usuário não vê nem mexe no que é de outro =====
select t.login(:intruso);
select t.eq('intruso não vê clientes do Rafael', (select count(*) from clients where id = :ana), 0::bigint);
select t.eq('intruso vê só o próprio cliente', (select count(*) from clients), 1::bigint);
select t.eq('intruso não vê pets do Rafael', (select count(*) from pets), 0::bigint);
select t.eq('intruso não vê hospedagens do Rafael', (select count(*) from stays), 0::bigint);
select t.eq('intruso não vê as configurações do Rafael', (select count(*) from settings), 0::bigint);
select t.eq('intruso: resumo do cliente do Rafael é nulo', my_loyalty_summary(:ana) is null, true);
select t.eq('intruso: my_cards lista só o dele', json_array_length(my_cards()), 1);
select t.eq('intruso: my_cards não traz o Rafael', my_cards()::text like '%Ana Souza%', false);
select t.throws('intruso não lança hospedagem no cliente do Rafael', format('insert into stays (client_id, check_in, check_out) values (%L, %L, %L)', :ana, '2030-01-01', '2030-01-03'), '42501');
select t.throws('intruso não põe pet no cliente do Rafael', format('insert into pets (client_id, name) values (%L, %L)', :ana, 'Invasor'), '42501');
select t.throws('intruso não cria registro em nome do Rafael', format('insert into clients (owner_id, name) values (%L, %L)', :rafael, 'Falso'), '42501');
select t.throws('intruso não chama loyalty_summary direto', format('select loyalty_summary(%L)', :ana), '42501');
update clients set name = 'Hackeado' where id = :ana;
delete from clients where id = :ana;
delete from stays where client_id = :ana;
select t.admin();
select t.eq('intruso não conseguiu alterar o cliente', (select name from clients where id = :ana), 'Ana Souza');
select t.eq('intruso não conseguiu apagar as hospedagens', (select count(*) from stays where client_id = :ana), 5::bigint);

-- ===== 12. Painel do Rafael =====
select t.login(:rafael);
select t.eq('my_cards lista exatamente os clientes do Rafael', json_array_length(my_cards()), (select count(*)::int from clients));
select t.eq('my_cards não traz cliente de outro dono', my_cards()::text like '%intruso%', false);
select t.eq('my_cards traz o telefone (só para o dono)', my_cards()->0->>'phone', '11 98765-4321');
select t.eq('my_cards traz o id', (my_cards()->0->>'id')::uuid, :ana::uuid);
select t.eq('my_cards tem next_is_free para o selo da lista', my_cards()->0->>'next_is_free', 'false');
select t.throws('Rafael não chama loyalty_summary direto', format('select loyalty_summary(%L)', :ana), '42501');

-- ===== 13. Financeiro: valor da diária, valor da hospedagem e prints do Petlove =====
select t.login(:rafael);
insert into settings (nights_per_reward) values (7) on conflict (owner_id) do nothing;
update settings set daily_rate_cents = 8000;
select t.eq('valor da diária fica gravado', (select daily_rate_cents from settings), 8000);
select t.throws('valor da diária negativo é recusado', 'update settings set daily_rate_cents = -1', '23514');
select t.eq('hospedagem antiga fica sem valor (null)', (select count(*) from stays where amount_cents is null and client_id = :ana) > 0, true);
select t.stay(:ana, '2031-01-01', '2031-01-03');
update stays set amount_cents = 16000 where client_id = :ana and check_in = '2031-01-01';
select t.eq('valor cobrado fica gravado na hospedagem', (select amount_cents from stays where client_id = :ana and check_in = '2031-01-01'), 16000);
select t.throws('valor cobrado negativo é recusado', format('update stays set amount_cents = -5 where client_id = %L', :ana), '23514');
select t.eq('o link público não mostra valores', (public_card((select public_token from clients where id = :ana))::jsonb)::text like '%16000%' or (public_card((select public_token from clients where id = :ana))::jsonb)::text like '%amount%', false);

insert into petlove_reports (period_kind, year, month, net_cents, fees_cents) values ('month', 2026, 11, 123456, 2000);
insert into petlove_reports (period_kind, year, net_cents) values ('year', 2026, 999900);
select t.eq('print do mês e do ano gravados', (select count(*) from petlove_reports), 2::bigint);
select t.eq('print do ano fica com mês 0', (select month from petlove_reports where period_kind = 'year'), 0);
select t.throws('o mesmo mês não entra duas vezes', $$insert into petlove_reports (period_kind, year, month, net_cents) values ('month', 2026, 11, 1)$$, '23505');
select t.throws('o mesmo ano não entra duas vezes', $$insert into petlove_reports (period_kind, year, net_cents) values ('year', 2026, 1)$$, '23505');
select t.throws('print de mês precisa de mês 1..12', $$insert into petlove_reports (period_kind, year, month, net_cents) values ('month', 2026, 13, 1)$$, '23514');
select t.throws('print de mês sem mês é recusado', $$insert into petlove_reports (period_kind, year, net_cents) values ('month', 2026, 1)$$, '23514');
select t.throws('print de ano com mês é recusado', $$insert into petlove_reports (period_kind, year, month, net_cents) values ('year', 2027, 5, 1)$$, '23514');
select t.throws('valor do Petlove negativo é recusado', $$insert into petlove_reports (period_kind, year, month, net_cents) values ('month', 2026, 1, -1)$$, '23514');
select t.throws('ano absurdo é recusado', $$insert into petlove_reports (period_kind, year, month, net_cents) values ('month', 1999, 1, 1)$$, '23514');
insert into petlove_bookings (code, check_in, nights, pets_count, gross_cents, net_cents) values ('ABC123', '2026-10-18', 6, 1, 60000, 45000);
select t.throws('a mesma reserva do Petlove não entra duas vezes', $$insert into petlove_bookings (code, check_in, net_cents) values ('ABC123', '2026-10-18', 45000)$$, '23505');
select t.throws('reserva sem código é recusada', $$insert into petlove_bookings (code, check_in, net_cents) values ('', '2026-10-18', 1)$$, '23514');
select t.throws('reserva com valor negativo é recusada', $$insert into petlove_bookings (code, check_in, net_cents) values ('NEG', '2026-10-18', -1)$$, '23514');

select t.anon();
select t.throws('anônimo não lê prints do Petlove', 'select * from petlove_reports', '42501');
select t.throws('anônimo não grava print do Petlove', $$insert into petlove_reports (period_kind, year, month, net_cents) values ('month', 2026, 1, 1)$$, '42501');
select t.throws('anônimo não lê reservas do Petlove', 'select * from petlove_bookings', '42501');

select t.login(:intruso);
select t.eq('intruso não vê os prints do Rafael', (select count(*) from petlove_reports), 0::bigint);
select t.eq('intruso não vê o valor da diária do Rafael', (select count(*) from settings where daily_rate_cents = 8000), 0::bigint);
select t.throws('intruso não grava print em nome do Rafael', format($$insert into petlove_reports (owner_id, period_kind, year, month, net_cents) values (%L, 'month', 2026, 1, 1)$$, :rafael), '42501');
select t.eq('intruso não vê as reservas do Rafael', (select count(*) from petlove_bookings), 0::bigint);
select t.throws('intruso não grava reserva em nome do Rafael', format($$insert into petlove_bookings (owner_id, code, check_in, net_cents) values (%L, 'X1', '2026-10-18', 1)$$, :rafael), '42501');
update petlove_bookings set net_cents = 1;
delete from petlove_bookings;
insert into petlove_bookings (code, check_in, net_cents) values ('ABC123', '2026-10-18', 5);
select t.eq('intruso grava a própria reserva com o mesmo código', (select count(*) from petlove_bookings), 1::bigint);
update petlove_reports set net_cents = 1;
delete from petlove_reports;
insert into petlove_reports (period_kind, year, month, net_cents) values ('month', 2026, 11, 5);
select t.eq('intruso grava o próprio mês sem bater no do Rafael', (select count(*) from petlove_reports), 1::bigint);
select t.admin();
select t.eq('intruso não alterou nem apagou os prints do Rafael', (select sum(net_cents) from petlove_reports where owner_id = :rafael), 1123356::bigint);
select t.eq('intruso não alterou nem apagou as reservas do Rafael', (select sum(net_cents) from petlove_bookings where owner_id = :rafael), 45000::bigint);

-- ===== Pagamentos (Mercado Pago) =====
create function t.server() returns void language plpgsql as $$
begin perform set_config('role', 'service_role', true); end $$;
grant execute on function t.server() to public;
select t.login(:rafael);
insert into clients (id, name) values ('00000000-0000-0000-0000-0000000000f1', 'Paga');
insert into stays (id, client_id, check_in, check_out, amount_cents, payment_status) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f1', '2030-01-01', '2030-01-03', 16000, 'open'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000f1', '2030-02-01', '2030-02-03', 16000, default);
select t.eq('hospedagem nasce sem cobrança', (select payment_status from stays where id = '00000000-0000-0000-0000-0000000000a2'), 'none');
select t.throws('cobrar sem valor é recusado', $$insert into stays (client_id, check_in, check_out, payment_status) values ('00000000-0000-0000-0000-0000000000f1', '2030-03-01', '2030-03-02', 'open')$$, '23514');
select t.throws('situação inventada é recusada', $$update stays set payment_status = 'x' where id = '00000000-0000-0000-0000-0000000000a1'$$, '23514');
select t.throws('nem o cuidador logado registra pagamento', $$select record_payment('1', '00000000-0000-0000-0000-0000000000a1', 'approved', 'pix', 16000, 0)$$, '42501');
select t.throws('nem o cuidador logado grava na tabela de pagamentos', $$insert into payments (owner_id, mp_payment_id, status, amount_cents) values (auth.uid(), '1', 'approved', 1)$$, '42501');
select public_token as tok from clients where id = '00000000-0000-0000-0000-0000000000f1' \gset
select t.anon();
select t.throws('anônimo não registra pagamento', $$select record_payment('1', '00000000-0000-0000-0000-0000000000a1', 'approved', 'pix', 16000, 0)$$, '42501');
select t.throws('anônimo não lê pagamentos', 'select * from payments', '42501');
select t.eq('link público mostra o valor só da cobrança em aberto', (select string_agg(coalesce(x ->> 'charge_cents', '-'), ',') from json_array_elements(public_card(:'tok') -> 'stays') x), '-,16000');
select t.server();
select t.eq('pagamento pendente não quita', record_payment('p1', '00000000-0000-0000-0000-0000000000a1', 'pending', 'bank_transfer', 16000, 0), 'open');
select t.eq('recusado não quita', record_payment('p2', '00000000-0000-0000-0000-0000000000a1', 'rejected', 'credit_card', 16000, 0), 'open');
select t.eq('valor menor que o total não quita', record_payment('p3', '00000000-0000-0000-0000-0000000000a1', 'approved', 'credit_card', 15999, 0), 'open');
select t.eq('hospedagem inexistente é ignorada', record_payment('p9', gen_random_uuid(), 'approved', 'credit_card', 1, 0), 'unknown');
select record_payment('p3', '00000000-0000-0000-0000-0000000000a1', 'refunded', 'credit_card', 15999, 15999);
select t.eq('valor inteiro aprovado quita', record_payment('p1', '00000000-0000-0000-0000-0000000000a1', 'approved', 'bank_transfer', 16000, 0), 'paid');
select t.eq('aviso repetido não muda nada', record_payment('p1', '00000000-0000-0000-0000-0000000000a1', 'approved', 'bank_transfer', 16000, 0), 'paid');
select t.eq('o mesmo pagamento não vale para outra hospedagem', record_payment('p1', '00000000-0000-0000-0000-0000000000a2', 'approved', 'bank_transfer', 16000, 0), 'none');
select t.eq('estorno parcial continua paga', record_payment('p1', '00000000-0000-0000-0000-0000000000a1', 'approved', 'bank_transfer', 16000, 1000), 'paid');
select t.eq('estorno total desfaz sem cobrar de novo', record_payment('p1', '00000000-0000-0000-0000-0000000000a1', 'refunded', 'bank_transfer', 16000, 16000), 'none');
-- 50% agora, 50% depois
select t.login(:rafael);
insert into stays (id, client_id, check_in, check_out, amount_cents, payment_status) values
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000f1', '2030-04-01', '2030-04-03', 16001, 'open');
select t.server();
select t.eq('metade paga: continua em aberto', record_payment('h1', '00000000-0000-0000-0000-0000000000a3', 'approved', 'bank_transfer', 8001, 0), 'open');
select t.anon();
select t.eq('o cartão mostra quanto já entrou', (public_card(:'tok') -> 'stays' -> 0 ->> 'received_cents'), '8001');
select t.server();
select t.eq('a mesma metade avisada de novo não soma duas vezes', record_payment('h1', '00000000-0000-0000-0000-0000000000a3', 'approved', 'bank_transfer', 8001, 0), 'open');
select t.eq('as duas metades quitam', record_payment('h2', '00000000-0000-0000-0000-0000000000a3', 'approved', 'credit_card', 8000, 0), 'paid');
select t.eq('estorno de uma metade: deixa de estar paga', record_payment('h2', '00000000-0000-0000-0000-0000000000a3', 'refunded', 'credit_card', 8000, 8000), 'none');
select t.login(:rafael);
update stays set payment_status = 'paid', paid_via = 'manual' where id = '00000000-0000-0000-0000-0000000000a2';
select t.eq('cuidador vê os pagamentos dele', (select count(*) from payments), 5::bigint);
select t.server();
select t.eq('estorno não mexe no que foi marcado à mão', record_payment('p5', '00000000-0000-0000-0000-0000000000a2', 'refunded', 'credit_card', 16000, 16000), 'paid');
select t.login(:intruso);
select t.eq('intruso não vê pagamentos do Rafael', (select count(*) from payments), 0::bigint);
select t.login(:rafael);
delete from stays where id = '00000000-0000-0000-0000-0000000000a1';
select t.eq('apagar a hospedagem mantém o registro do pagamento', (select count(*) from payments where stay_id is null), 3::bigint);

select t.admin();
\echo
\echo ===== Resultado =====
select format('%s %s%s', case when ok then 'ok    ' else 'FALHOU' end, name, coalesce('  -> ' || detail, '')) from t.results order by n;
select format('%s testes, %s falharam', count(*), count(*) filter (where not ok)) from t.results;
select (count(*) filter (where not ok) = 0) as all_ok from t.results \gset
rollback;
\if :all_ok
\else
do $$ begin raise exception 'TESTES FALHARAM'; end $$;
\endif
