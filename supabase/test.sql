-- Testes do esquema (rodar num Postgres com auth stub; ver README)
\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
begin;
set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into clients (id, name, phone) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Ana Souza', '11 98765-4321');
insert into pets (client_id, name) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Thor'), ('aaaaaaaa-0000-0000-0000-000000000001', 'Mel');
insert into stays (client_id, check_in, check_out, pets_count) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '2026-10-01', '2026-10-04', 2),
  ('aaaaaaaa-0000-0000-0000-000000000001', '2026-11-10', '2026-11-15', 2);
select 'T1 por estadia (8 noites): ' || (my_loyalty_summary('aaaaaaaa-0000-0000-0000-000000000001')::jsonb - 'stays' - 'pets')::text;
insert into redemptions (client_id) values ('aaaaaaaa-0000-0000-0000-000000000001');
select 'T2 após resgate: available=' || (my_loyalty_summary('aaaaaaaa-0000-0000-0000-000000000001')->>'available');
insert into settings (owner_id, count_mode) values (auth.uid(), 'pet');
select 'T3 por pet (16 diárias): ' || (my_loyalty_summary('aaaaaaaa-0000-0000-0000-000000000001')::jsonb - 'stays' - 'pets')::text;
select 'T4 my_cards: ' || json_array_length(my_cards());
commit;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select 'T5 outro usuário vê clientes: ' || count(*) from clients;
select 'T6 outro usuário resumo: ' || coalesce(my_loyalty_summary('aaaaaaaa-0000-0000-0000-000000000001')::text, 'null');
select 'T7 outro usuário my_cards: ' || my_cards()::text;
savepoint s;
insert into stays (client_id, check_in, check_out) values ('aaaaaaaa-0000-0000-0000-000000000001', '2026-12-01', '2026-12-30');
rollback to s;
select 'T8 outro usuário loyalty_summary direto:';
savepoint s2;
select loyalty_summary('aaaaaaaa-0000-0000-0000-000000000001');
rollback to s2;
rollback;

select public_token as tok from clients limit 1 \gset
begin;
set local role anon;
select 'T9 anon lê clients:';
savepoint a; select count(*) from clients; rollback to a;
select 'T10 anon my_cards:';
savepoint b; select my_cards(); rollback to b;
select 'T11 anon public_card token certo: ' || (public_card(:'tok')::jsonb - 'stays')::text;
select 'T12 anon public_card token errado: ' || coalesce(public_card('00000000000000000000000000000000')::text, 'null');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select 'T13 saída antes da entrada:';
savepoint c;
insert into stays (client_id, check_in, check_out) values ('aaaaaaaa-0000-0000-0000-000000000001', '2026-12-05', '2026-12-05');
rollback to c;
rollback;
