-- Migração: diária grátis vira saldo acumulado (usada na próxima hospedagem) e o cartão mostra a noite grátis.
-- Só troca a função loyalty_summary. Não mexe em dados, tabelas nem permissões. Pode rodar mais de uma vez.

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
