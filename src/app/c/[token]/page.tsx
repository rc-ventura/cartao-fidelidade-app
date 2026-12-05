import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { formatDate, formatDay, plural, type Card } from "@/lib/types";
import { Hero } from "../../reward";

export const metadata: Metadata = {
  title: "Meu cartão fidelidade",
  robots: { index: false, follow: false },
};

export default async function PublicCard({ params }: PageProps<"/c/[token]">) {
  const { token } = await params;
  if (!/^[0-9a-f]{32}$/.test(token)) notFound();

  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("public_card", { p_token: token });
  if (!data) notFound();
  const card = data as Card;
  const firstName = card.client_name.split(" ")[0];

  return (
    <main className="page narrow public">
      <p className="muted small center">{card.business_name}</p>
      <h1 className="center">Olá, {firstName}</h1>
      {card.pets.length > 0 && <p className="center muted">{card.pets.join(" · ")}</p>}

      <section className="card">
        <Hero card={card} size={132} />
        <p className="center muted small top-gap">
          {card.nights_per_reward} diárias = 🎁 1 grátis
        </p>
      </section>

      {card.stays.length > 0 && (
        <section className="card">
          <ul className="plain stay-list">
            {card.stays.map((s) => (
              <li key={s.id}>
                <span className="stay-main">
                  <span>{formatDate(s.check_in)} → {formatDate(s.check_out)}</span>
                  {s.free > 0 && (
                    <span className="stay-chips">
                      {(s.free_dates ?? []).map((d) => (
                        <span key={d} className="chip gift" title="Diária grátis">🎁 {formatDay(d)}</span>
                      ))}
                    </span>
                  )}
                </span>
                <strong>{plural(s.nights, "diária", "diárias")}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
