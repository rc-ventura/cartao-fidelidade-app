-- Testes do esquema. Grava dados: rode só num banco de teste (ver README).
\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
\set c '''aaaaaaaa-0000-0000-0000-000000000001'''
begin;
set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into clients (id, name, phone) values (:c, 'Ana Souza', '11 98765-4321');
insert into pets (client_id, name) values (:c, 'Thor'), (:c, 'Mel');

-- Modo padrão: por pet. 2 pets x 3 noites = 6 diárias
insert into stays (client_id, check_in, check_out, pets_count) values (:c, '2026-10-01', '2026-10-04', 2);
select 'T1 6 diárias, progress=6 missing=1: ' || (loyalty_s::jsonb - 'stays' - 'pets' - 'client_name' - 'business_name')::text from (select my_loyalty_summary(:c) loyalty_s) x;

-- +1 noite com 2 pets => 8 diárias: a 8ª é grátis, ciclo recomeça
insert into stays (client_id, check_in, check_out, pets_count) values (:c, '2026-11-10', '2026-11-11', 2);
select 'T2 8 diárias: free_total=' || (my_loyalty_summary(:c)->>'free_total') || ' progress=' || (my_loyalty_summary(:c)->>'progress');
select 'T3 estadia 2 tem 1 grátis e 1 paga: ' || (my_loyalty_summary(:c)->'stays'->0)::text;

-- Estadia longa cruza dois ciclos: 1 pet, 20 noites. Antes: 8 diárias. Total 28 => 3 grátis (nº 8,16,24 ... 8 já contada)
insert into stays (client_id, check_in, check_out, pets_count) values (:c, '2026-12-01', '2026-12-21', 1);
select 'T4 28 diárias: free_total=' || (my_loyalty_summary(:c)->>'free_total') || ' (esperado 3) progress=' || (my_loyalty_summary(:c)->>'progress') || ' (esperado 4)';

-- Inserir estadia anterior no tempo recalcula tudo
insert into stays (client_id, check_in, check_out, pets_count) values (:c, '2026-01-01', '2026-01-02', 1);
select 'T5 29 diárias: free_total=' || (my_loyalty_summary(:c)->>'free_total') || ' (esperado 3) progress=' || (my_loyalty_summary(:c)->>'progress') || ' (esperado 5)';

-- Modo por estadia
insert into settings (owner_id, count_mode) values (auth.uid(), 'stay');
select 'T6 por estadia: total=' || (my_loyalty_summary(:c)->>'total_nights') || ' (esperado 3+1+20+1=25) free=' || (my_loyalty_summary(:c)->>'free_total');

-- Marca: com 7 pagas, a próxima é grátis
update settings set count_mode = 'pet', nights_per_reward = 7 where owner_id = auth.uid();
delete from stays;
insert into stays (client_id, check_in, check_out, pets_count) values (:c, '2026-10-01', '2026-10-08', 1);
select 'T7 7 diárias: next_is_free=' || (my_loyalty_summary(:c)->>'next_is_free') || ' missing=' || (my_loyalty_summary(:c)->>'missing');
select 'T8 my_cards: ' || json_array_length(my_cards());
commit;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select 'T9 outro usuário vê clientes: ' || count(*) from clients;
select 'T10 outro usuário resumo: ' || coalesce(my_loyalty_summary(:c)::text, 'null');
select 'T11 outro usuário my_cards: ' || my_cards()::text;
savepoint s;
insert into stays (client_id, check_in, check_out) values (:c, '2026-12-01', '2026-12-30');
rollback to s;
savepoint s2;
select 'T12 loyalty_summary direto:';
select loyalty_summary(:c);
rollback to s2;
rollback;

select public_token as tok from clients limit 1 \gset
begin;
set local role anon;
savepoint a; select 'T13 anon lê clients: ' || count(*) from clients; rollback to a;
savepoint b; select 'T14 anon my_cards:'; select my_cards(); rollback to b;
select 'T15 anon public_card token certo: ' || (public_card(:'tok')::jsonb - 'stays')::text;
select 'T16 anon token errado: ' || coalesce(public_card('00000000000000000000000000000000')::text, 'null');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
savepoint c1;
select 'T17 saída = entrada:';
insert into stays (client_id, check_in, check_out) values (:c, '2026-12-05', '2026-12-05');
rollback to c1;
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
savepoint d1;
select 'T18 hospedagem sobreposta (deve falhar):';
insert into stays (client_id, check_in, check_out) values (:c, '2026-10-03', '2026-10-06');
rollback to d1;
select 'T19 hospedagem colada (saída = entrada da outra) é permitida: ' || count(*) from (
  select 1 from (select 1) x) y;
insert into stays (client_id, check_in, check_out) values (:c, '2026-10-08', '2026-10-09');
savepoint d2;
select 'T20 estadia de 120 noites (deve falhar):';
insert into stays (client_id, check_in, check_out) values (:c, '2027-01-01', '2027-05-01');
rollback to d2;
savepoint d3;
select 'T21 pets_count 0 (deve falhar):';
insert into stays (client_id, check_in, check_out, pets_count) values (:c, '2027-06-01', '2027-06-02', 0);
rollback to d3;
rollback;
