import Link from "next/link";
import { supabaseServer } from "@/lib/supabase";
import { MONTHS, MONTHS_FULL, share, summarizeYear, type PetloveBooking, type PetloveReport } from "@/lib/finance";
import { formatBRL, nightsBetween, stayUnits } from "@/lib/pricing";
import { deletePetloveBooking, deletePetloveReport } from "../actions";
import { Icon } from "../icons";
import { Header, TabBar } from "../nav";

type StayRow = { check_in: string; check_out: string; pets_count: number; amount_cents: number | null };

/** Barra dividida: app (laranja) x Petlove (verde). */
function Split({ app, petlove }: { app: number; petlove: number }) {
  const total = app + petlove;
  if (total <= 0) return null;
  return (
    <div className="split" role="img" aria-label={`App ${share(app, total)}%, Petlove ${share(petlove, total)}%`}>
      <span className="split-app" style={{ width: `${(app / total) * 100}%` }} />
      <span className="split-petlove" style={{ width: `${(petlove / total) * 100}%` }} />
    </div>
  );
}

function Totals({ label, app, petlove, testid }: { label: string; app: number; petlove: number | null; testid: string }) {
  const total = app + (petlove ?? 0);
  return (
    <section className="card" data-testid={testid}>
      <h2>{label}</h2>
      <p className="money-big">{formatBRL(total)}</p>
      <Split app={app} petlove={petlove ?? 0} />
      <dl className="kv">
        <div>
          <dt><i className="dot dot-app" /> No app {total > 0 && <span className="small">{share(app, total)}%</span>}</dt>
          <dd>{formatBRL(app)}</dd>
        </div>
        <div>
          <dt><i className="dot dot-petlove" /> Petlove {petlove !== null && total > 0 && <span className="small">{share(petlove, total)}%</span>}</dt>
          <dd>{petlove === null ? <span className="muted small">nada importado</span> : formatBRL(petlove)}</dd>
        </div>
      </dl>
    </section>
  );
}

export default async function FinancePage({ searchParams }: PageProps<"/financeiro">) {
  const sp = await searchParams;
  const [ty, tm] = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }).split("-").map(Number);
  const year = Number(sp.ano) >= 2000 && Number(sp.ano) <= 2100 ? Number(sp.ano) : ty;
  const month = Number(sp.mes) >= 1 && Number(sp.mes) <= 12 ? Number(sp.mes) : year === ty ? tm : 12;

  const supabase = await supabaseServer();
  const [{ data: stays }, { data: settings }, { data: reports }, { data: bookings }] = await Promise.all([
    supabase.from("stays").select("check_in, check_out, pets_count, amount_cents"),
    supabase.from("settings").select("count_mode").maybeSingle(),
    supabase.from("petlove_reports").select("*"),
    supabase.from("petlove_bookings").select("id, code, check_in, nights, pets_count, gross_cents, net_cents"),
  ]);
  const mode = settings?.count_mode === "stay" ? "stay" : "pet";
  const money = ((stays ?? []) as StayRow[]).map((s) => ({
    check_in: s.check_in,
    amount_cents: s.amount_cents,
    units: stayUnits(nightsBetween(s.check_in, s.check_out), s.pets_count, mode),
  }));
  const allReports = (reports ?? []) as (PetloveReport & { id: string })[];
  const allBookings = (bookings ?? []) as (PetloveBooking & { id: string })[];
  const y = summarizeYear(year, money, allReports, allBookings);
  const yearBookings = allBookings
    .filter((b) => b.check_in.startsWith(`${year}-`))
    .sort((a, b) => a.check_in.localeCompare(b.check_in));
  const overridden = y.months.filter((r) => r.petloveSource === "report" && r.petloveBookings > 0);
  const m = y.months[month - 1];
  const yearReports = allReports
    .filter((r) => r.year === year)
    .sort((a, b) => a.month - b.month);
  const maxMonth = Math.max(1, ...y.months.map((r) => r.total));

  const href = (yy: number, mm: number) => `/financeiro?ano=${yy}&mes=${mm}`;
  const prev = month === 1 ? href(year - 1, 12) : href(year, month - 1);
  const next = month === 12 ? href(year + 1, 1) : href(year, month + 1);

  return (
    <>
      <Header title="Financeiro" />
      <main className="page">
        <div className="row between month-nav">
          <Link href={prev} className="icon-button" aria-label="Mês anterior"><Icon name="voltar" size={20} /></Link>
          <strong>{MONTHS_FULL[month - 1]} de {year}</strong>
          <Link href={next} className="icon-button" aria-label="Próximo mês"><Icon name="abrir" size={20} /></Link>
        </div>

        <Totals label="Total do mês" app={m.app} petlove={m.petlove} testid="mes" />
        <p className="muted small center">
          No app: {m.appStays} {m.appStays === 1 ? "hospedagem" : "hospedagens"}, {m.appUnits} {m.appUnits === 1 ? "diária" : "diárias"}
          {m.appUnits > 0 && m.app > 0 ? ` · média ${formatBRL(Math.round(m.app / m.appUnits))}/diária` : ""}
        </p>

        <Totals label={`Total de ${year}${year === ty ? " até agora" : ""}`} app={y.app} petlove={y.petlove} testid="ano" />
        {y.petloveSource === "year" && y.petloveUnassigned > 0 && (
          <p className="muted small center">
            Petlove do ano pelo resumo anual; {formatBRL(y.petloveUnassigned)} sem detalhe por mês (não aparece mês a mês).
          </p>
        )}
        {y.missingAmount > 0 && (
          <p className="notice small">
            {y.missingAmount} {y.missingAmount === 1 ? "hospedagem de" : "hospedagens de"} {year} sem valor (registradas antes da calculadora).
            Abra o cliente e toque em “sem valor ✎” no histórico para preencher.
          </p>
        )}

        <Link href={`/financeiro/petlove?ano=${year}&mes=${month}`} className="card item">
          <Icon name="importar" />
          <strong className="item-main">Importar do Petlove</strong>
          <Icon name="abrir" size={18} />
        </Link>

        <section className="card">
          <h2>Mês a mês</h2>
          <table className="months">
            <thead>
              <tr><th>Mês</th><th>App</th><th>Petlove</th><th>Total</th></tr>
            </thead>
            <tbody>
              {y.months.map((r) => (
                <tr key={r.month} className={r.month === month ? "current" : undefined}>
                  <td><Link href={href(year, r.month)}>{MONTHS[r.month - 1]}</Link></td>
                  <td>{r.app ? formatBRL(r.app) : "–"}</td>
                  <td>{r.petlove === null ? "–" : formatBRL(r.petlove)}</td>
                  <td>
                    <strong>{r.total ? formatBRL(r.total) : "–"}</strong>
                    {r.total > 0 && <span className="mini-bar" aria-hidden="true">
                      <span className="split-app" style={{ width: `${(r.app / maxMonth) * 100}%` }} />
                      <span className="split-petlove" style={{ width: `${((r.petlove ?? 0) / maxMonth) * 100}%` }} />
                    </span>}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>{year}</td>
                <td>{formatBRL(y.app)}</td>
                <td>{y.petlove === null ? "–" : formatBRL(y.petlove)}</td>
                <td><strong>{formatBRL(y.total)}</strong></td>
              </tr>
            </tfoot>
          </table>
          <div className="row center-row top-gap">
            <Link href={href(year - 1, month)} className="button">‹ {year - 1}</Link>
            <Link href={href(year + 1, month)} className="button">{year + 1} ›</Link>
          </div>
        </section>

        <details className="card">
          <summary>Reservas do Petlove em {year}{yearBookings.length > 0 && <span className="pill-count">{yearBookings.length}</span>}</summary>
          {yearBookings.length === 0 ? (
            <p className="muted">Nenhuma ainda. <Link href={`/financeiro/petlove?ano=${year}&mes=${month}`} className="underline">Importar reservas</Link></p>
          ) : (
            <ul className="plain">
              {yearBookings.map((b) => (
                <li key={b.id} className="row between">
                  <span>
                    {b.check_in.slice(8, 10)}/{b.check_in.slice(5, 7)} <span className="muted small">#{b.code}</span>: <strong>{formatBRL(b.net_cents)}</strong>
                    {b.nights != null && <span className="muted small"> · {b.nights} {b.nights === 1 ? "noite" : "noites"}</span>}
                    {b.gross_cents != null && <span className="muted small"> · bruto {formatBRL(b.gross_cents)}</span>}
                  </span>
                  <form action={deletePetloveBooking}>
                    <input type="hidden" name="booking_id" value={b.id} />
                    <button className="icon-button quiet" aria-label={`Apagar reserva ${b.code}`}><Icon name="apagar" size={20} /></button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          {y.petloveFees.gross > 0 && (
            <p className="muted small">
              Taxa do Petlove: {formatBRL(y.petloveFees.gross - y.petloveFees.net)} de {formatBRL(y.petloveFees.gross)} (
              {share(y.petloveFees.gross - y.petloveFees.net, y.petloveFees.gross)}%).
            </p>
          )}
          {overridden.length > 0 && (
            <p className="muted small">
              Em {overridden.map((r) => MONTHS_FULL[r.month - 1]).join(", ")} vale o resumo do mês; as reservas não somam em cima dele.
            </p>
          )}
        </details>

        <details className="card">
          <summary>Resumos do Petlove em {year}{yearReports.length > 0 && <span className="pill-count">{yearReports.length}</span>}</summary>
          {yearReports.length === 0 ? (
            <p className="muted">Nenhum ainda. <Link href={`/financeiro/petlove?ano=${year}&mes=${month}`} className="underline">Digitar um resumo</Link></p>
          ) : (
            <ul className="plain">
              {yearReports.map((r) => (
                <li key={r.id} className="row between">
                  <span>
                    {r.period_kind === "year" ? `Ano ${r.year}` : `${MONTHS_FULL[r.month - 1]}`}: <strong>{formatBRL(r.net_cents)}</strong>
                    {r.services_count != null && <span className="muted small"> · {r.services_count} serviços</span>}
                    {r.fees_cents != null && <span className="muted small"> · taxas {formatBRL(r.fees_cents)}</span>}
                  </span>
                  <form action={deletePetloveReport}>
                    <input type="hidden" name="report_id" value={r.id} />
                    <button className="icon-button quiet" aria-label={`Apagar resumo de ${r.period_kind === "year" ? r.year : MONTHS_FULL[r.month - 1]}`}><Icon name="apagar" size={20} /></button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </details>
      </main>
      <TabBar active="financeiro" />
    </>
  );
}
