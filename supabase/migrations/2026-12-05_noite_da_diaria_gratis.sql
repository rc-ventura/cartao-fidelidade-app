-- Migração: o cartão passa a informar em qual noite de cada estadia caiu a diária grátis.
-- Só troca a função loyalty_summary (acrescenta 'free_dates' em cada hospedagem).
-- Não mexe em dados, tabelas nem permissões. Pode rodar mais de uma vez.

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
