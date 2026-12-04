import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { formatDate, plural, type Card } from "@/lib/types";
import { Stamps } from "../../stamps";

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
      <h1 className="center">Olá, {firstName}! 🐾</h1>
      {card.pets.length > 0 && <p className="center muted">Cartão de {card.pets.join(" e ")}</p>}

      <section className="card">
        <Stamps card={card} />
        <p className="center big">
          {card.next_is_free
            ? "🎉 Sua próxima diária é grátis!"
            : `Faltam ${plural(card.missing, "diária", "diárias")} para a grátis`}
        </p>
        <p className="center muted small">
          Depois de {card.nights_per_reward} diárias, a seguinte é grátis{card.count_mode === "pet" ? " (conta por pet)" : ""}.
          {card.free_total > 0 && ` Você já ganhou ${plural(card.free_total, "diária grátis", "diárias grátis")}.`}
        </p>
      </section>

      {card.stays.length > 0 && (
        <section className="card">
          <h2>Histórico</h2>
          <ul className="plain">
            {card.stays.map((s) => (
              <li key={s.id} className="row between">
                <span>
                  {formatDate(s.check_in)} → {formatDate(s.check_out)}
                  {s.free > 0 && <span className="tag">🎁 {s.free} grátis</span>}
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
