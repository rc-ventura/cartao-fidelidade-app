import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { formatDate, formatDay, plural, type Card } from "@/lib/types";
import { formatBRL } from "@/lib/pricing";
import { paymentsEnabled } from "@/lib/mercado-pago";
import { payOptions } from "@/lib/payments";
import { payStay } from "../../actions";
import { Hero } from "../../reward";

export const metadata: Metadata = {
  title: "Meu cartão fidelidade",
  robots: { index: false, follow: false },
};

const NOTICES: Record<string, string> = {
  aprovado: "Pagamento confirmado. Obrigado! 🐾",
  pendente: "Pagamento em análise. Assim que for confirmado, aparece aqui. Não precisa pagar de novo.",
  falhou: "O pagamento não foi concluído. Você pode tentar de novo.",
  indisponivel: "Não foi possível abrir o pagamento agora. Tente de novo em alguns minutos.",
};
const PART_LABEL = { full: "Pagar tudo", half: "Pagar 50% agora", rest: "Pagar o restante" };

export default async function PublicCard({ params, searchParams }: PageProps<"/c/[token]">) {
  const { token } = await params;
  const { pagamento } = await searchParams;
  const notice = typeof pagamento === "string" && Object.hasOwn(NOTICES, pagamento) ? NOTICES[pagamento] : null;
  if (!/^[0-9a-f]{32}$/.test(token)) notFound();

  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("public_card", { p_token: token });
  if (!data) notFound();
  const card = data as Card;
  const open = paymentsEnabled() ? card.stays.filter((s) => s.payment_status === "open") : [];
  const firstName = card.client_name.split(" ")[0];

  return (
    <main className="page narrow public">
      <p className="muted small center">{card.business_name}</p>
      <h1 className="center">Olá, {firstName}</h1>
      {card.pets.length > 0 && <p className="center muted">{card.pets.join(" · ")}</p>}

      {notice && <p className="notice" role="status">{notice}</p>}

      {open.map((s) => {
        const received = s.received_cents ?? 0;
        return (
          <section key={s.id} className="card" data-testid="cobranca">
            <h2>Hospedagem a pagar</h2>
            <p className="muted small">{formatDate(s.check_in)} → {formatDate(s.check_out)}</p>
            <p className="money-big">{formatBRL((s.charge_cents ?? 0) - received)}</p>
            {received > 0 && <p className="muted small">Já pago: {formatBRL(received)} de {formatBRL(s.charge_cents ?? 0)}</p>}
            <form action={payStay} className="form">
              <input type="hidden" name="token" value={token} />
              <input type="hidden" name="stay_id" value={s.id} />
              {payOptions(s.charge_cents ?? 0, received).map((o) => (
                <button key={o.part} name="part" value={o.part} className={o.part === "half" ? undefined : "primary"}>
                  {PART_LABEL[o.part]}: {formatBRL(o.cents)}
                </button>
              ))}
            </form>
            <p className="muted small center">Pix ou cartão, pelo Mercado Pago</p>
          </section>
        );
      })}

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
                  {(s.free > 0 || s.payment_status === "paid") && (
                    <span className="stay-chips">
                      {s.payment_status === "paid" && <span className="chip ok">pago ✓</span>}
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
