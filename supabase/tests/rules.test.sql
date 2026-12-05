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

-- ===== 2. Regra do ciclo (por pet, N=7): 1 pet, N noites seguidas =====
-- Cada linha: noites -> (free_total, progress, missing, next_is_free)
select t.admin();
create function t.cycle(p_nights int) returns jsonb language plpgsql as $$
declare c uuid := gen_random_uuid(); r jsonb;
begin
  insert into clients (id, name) values (c, 'ciclo ' || p_nights);
  if p_nights > 0 then
    -- estadias de até 60 noites para respeitar o limite de 90
    declare d date := '2026-01-01'; n int := p_nights; chunk int;
    begin
      while n > 0 loop
        chunk := least(n, 60);
        insert into stays (client_id, check_in, check_out, pets_count) values (c, d, d + chunk, 1);
        d := d + chunk + 1; n := n - chunk;
      end loop;
    end;
  end if;
  r := my_loyalty_summary(c)::jsonb;
  return jsonb_build_object('free', r->'free_total', 'prog', r->'progress', 'miss', r->'missing', 'next', r->'next_is_free');
end $$;
grant execute on function t.cycle(int) to public;
select t.login(:rafael);

select t.eq('1 diária',  t.cycle(1),  '{"free":0,"prog":1,"miss":6,"next":false}'::jsonb);
select t.eq('6 diárias', t.cycle(6),  '{"free":0,"prog":6,"miss":1,"next":false}'::jsonb);
select t.eq('7 diárias: a próxima já é grátis', t.cycle(7), '{"free":0,"prog":7,"miss":0,"next":true}'::jsonb);
select t.eq('8 diárias: a 8ª foi grátis, ciclo zera', t.cycle(8), '{"free":1,"prog":0,"miss":7,"next":false}'::jsonb);
select t.eq('9 diárias', t.cycle(9),  '{"free":1,"prog":1,"miss":6,"next":false}'::jsonb);
select t.eq('15 diárias: próxima grátis de novo', t.cycle(15), '{"free":1,"prog":7,"miss":0,"next":true}'::jsonb);
select t.eq('16 diárias: segunda grátis', t.cycle(16), '{"free":2,"prog":0,"miss":7,"next":false}'::jsonb);
select t.eq('24 diárias: terceira grátis', t.cycle(24), '{"free":3,"prog":0,"miss":7,"next":false}'::jsonb);

-- ===== 3. Por pet vs por estadia =====
select t.stay(:ana, '2026-10-01', '2026-10-04', 2);  -- 3 noites x 2 pets
select t.eq('por pet: 3 noites x 2 pets = 6', t.sum(:ana)->>'total_nights', '6');
select t.eq('por pet: faltam 1', t.sum(:ana)->>'missing', '1');
select t.stay(:ana, '2026-11-10', '2026-11-11', 2);  -- +2 = 8
select t.eq('por pet: 8 diárias, 1 grátis', t.sum(:ana)->>'free_total', '1');
select t.eq('por pet: ciclo zerou', t.sum(:ana)->>'progress', '0');
select t.eq('estadia 2: 2 diárias, 1 grátis e 1 paga',
  (t.sum(:ana)->'stays'->0)::jsonb - 'id', '{"check_in":"2026-11-10","check_out":"2026-11-11","nights":2,"free":1,"paid":1,"free_dates":["2026-11-10"]}'::jsonb);
select t.eq('estadia 1: 6 diárias pagas, nenhuma grátis',
  (t.sum(:ana)->'stays'->1)::jsonb - 'id', '{"check_in":"2026-10-01","check_out":"2026-10-04","nights":6,"free":0,"paid":6,"free_dates":[]}'::jsonb);
select t.eq('histórico vem do mais novo para o mais antigo', (t.sum(:ana)->'stays'->0->>'check_in'), '2026-11-10');

insert into settings (owner_id, count_mode) values (auth.uid(), 'stay');
select t.eq('por estadia: 1 noite + 3 noites = 4 diárias (pets não multiplicam)', t.sum(:ana)->>'total_nights', '4');
select t.eq('por estadia: sem grátis ainda', t.sum(:ana)->>'free_total', '0');
update settings set count_mode = 'pet' where owner_id = auth.uid();
select t.eq('voltar para por pet recalcula o histórico', t.sum(:ana)->>'total_nights', '8');

-- Em qual noite caiu a grátis (2 pets: a 8ª diária cai na 1ª noite da estadia 2, idx 2 de 4 => noite 1)
select t.eq('estadia 2: a grátis caiu na noite de 10/11', ((t.sum(:ana)->'stays'->0)::jsonb)->'free_dates', '["2026-11-10"]'::jsonb);
select t.eq('estadia 1: sem grátis, sem datas', ((t.sum(:ana)->'stays'->1)::jsonb)->'free_dates', '[]'::jsonb);

-- ===== 4. Estadia longa que cruza ciclos =====
select t.stay(:ana, '2026-12-01', '2026-12-21', 1);  -- +20 => 28 no total
select t.eq('28 diárias => 3 grátis (8, 16, 24)', t.sum(:ana)->>'free_total', '3');
select t.eq('28 diárias => 4 no ciclo atual', t.sum(:ana)->>'progress', '4');
select t.eq('estadia longa: as grátis caem nas noites 8 e 16 (01/12 + 7 e + 15)', ((t.sum(:ana)->'stays'->0)::jsonb)->'free_dates', '["2026-12-08","2026-12-16"]'::jsonb);
select t.eq('estadia longa: 2 grátis dentro dela',
  (t.sum(:ana)->'stays'->0->>'free')::int, 2);

-- ===== 5. Ordem e correções =====
select t.stay(:ana, '2026-01-01', '2026-01-02', 1);   -- lançada depois, mas é a mais antiga
select t.eq('hospedagem antiga lançada depois entra na ordem certa', t.sum(:ana)->>'total_nights', '29');
select t.eq('...e o ciclo é recalculado pela data de entrada', t.sum(:ana)->>'free_total', '3');
delete from stays where client_id = :ana and check_in = '2026-12-01';
select t.eq('apagar hospedagem recalcula (29 - 20 = 9)', t.sum(:ana)->>'total_nights', '9');
select t.eq('apagar hospedagem recalcula as grátis', t.sum(:ana)->>'free_total', '1');

-- ===== 6. Configurações =====
update settings set nights_per_reward = 3 where owner_id = auth.uid();
select t.eq('N=3 muda o ciclo para 4: 9 diárias => 2 grátis', t.sum(:ana)->>'free_total', '2');
select t.eq('N=3: faltam 2 no ciclo (9 % 4 = 1)', t.sum(:ana)->>'missing', '2');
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
select t.eq('link: números batem com o painel', public_card(:'tok')->>'total_nights', '10');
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
select t.eq('intruso não conseguiu apagar as hospedagens', (select count(*) from stays where client_id = :ana), 4::bigint);

-- ===== 12. Painel do Rafael =====
select t.login(:rafael);
select t.eq('my_cards lista exatamente os clientes do Rafael', json_array_length(my_cards()), (select count(*)::int from clients));
select t.eq('my_cards não traz cliente de outro dono', my_cards()::text like '%intruso%', false);
select t.eq('my_cards traz o telefone (só para o dono)', my_cards()->0->>'phone', '11 98765-4321');
select t.eq('my_cards traz o id', (my_cards()->0->>'id')::uuid, :ana::uuid);
select t.eq('my_cards tem next_is_free para o selo da lista', my_cards()->0->>'next_is_free', 'false');
select t.throws('Rafael não chama loyalty_summary direto', format('select loyalty_summary(%L)', :ana), '42501');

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
