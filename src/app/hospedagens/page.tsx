import Link from "next/link";
import { formatBRL } from "@/lib/pricing";
import { STAY_TABS, stayTab } from "@/lib/stays";
import { supabaseServer } from "@/lib/supabase";
import { formatDate, plural, type CardWithId } from "@/lib/types";
import { Icon } from "../icons";
import { Avatar, Header, TabBar } from "../nav";

export default async function StaysPage({ searchParams }: PageProps<"/hospedagens">) {
  const { ver } = await searchParams;
  const supabase = await supabaseServer();
  const [{ data: cards }, { data: amounts }] = await Promise.all([
    supabase.rpc("my_cards"),
    supabase.from("stays").select("id, amount_cents"),
  ]);
  const amountOf = new Map(((amounts ?? []) as { id: string; amount_cents: number | null }[]).map((a) => [a.id, a.amount_cents]));
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const all = ((cards ?? []) as CardWithId[]).flatMap((c) =>
    c.stays.map((s) => ({ ...s, clientId: c.id, client: c.client_name, pets: c.pets, tab: stayTab(s, today) })),
  );
  const count = (id: string) => all.filter((s) => s.tab === id).length;
  // sem escolha: abre a primeira aba que tem alguma coisa
  const tab = STAY_TABS.find((t) => t.id === ver) ?? STAY_TABS.find((t) => count(t.id) > 0) ?? STAY_TABS[0];
  const shown = all
    .filter((s) => s.tab === tab.id)
    .sort((a, b) => a.check_in.localeCompare(b.check_in) * (tab.id === "concluidas" ? -1 : 1));

  return (
    <>
      <Header title="Hospedagens" />
      <main className="page">
        <div className="pills">
          {STAY_TABS.map((t) => (
            <Link key={t.id} href={`/hospedagens?ver=${t.id}`} className="pill" aria-current={t.id === tab.id ? "page" : undefined}>
              {t.label}{count(t.id) > 0 && <span className="pill-count">{count(t.id)}</span>}
            </Link>
          ))}
        </div>
        {shown.length === 0 ? (
          <p className="muted empty">{tab.empty}</p>
        ) : (
          <ul className="list">
            {shown.map((s) => {
              const amount = amountOf.get(s.id);
              return (
                <li key={s.id}>
                  <Link href={`/clientes/${s.clientId}`} className="card">
                    <span className="item">
                      <Avatar name={s.client} />
                      <span className="item-main">
                        <strong>{s.client}</strong>
                        <span className="muted small">{s.pets.join(", ") || "sem pets cadastrados"}</span>
                      </span>
                      <span className="chip">{plural(s.nights, "diária", "diárias")}</span>
                      <Icon name="abrir" size={18} />
                    </span>
                    <span className="item-foot">
                      <span>{formatDate(s.check_in)} → {formatDate(s.check_out)}</span>
                      {amount == null ? <span className="muted">sem valor</span> : <span>{s.payment_status === "paid" ? <span className="muted">pago ✓ </span> : s.payment_status === "open" ? <span className="muted">a receber </span> : null}<strong>{formatBRL(amount)}</strong></span>}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>
      <TabBar active="hospedagens" />
    </>
  );
}
