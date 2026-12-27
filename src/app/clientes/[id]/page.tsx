import { notFound } from "next/navigation";
import { paymentsEnabled } from "@/lib/mercado-pago";
import { siteOrigin } from "@/lib/site";
import { supabaseServer } from "@/lib/supabase";
import { formatDate, formatDay, plural, type Card } from "@/lib/types";
import { centsToInput, formatBRL } from "@/lib/pricing";
import { addPet, deleteClient, deletePet, deleteStay, setStayPayment, updateClient, updateStayAmount } from "../../actions";
import { StayForm } from "../../stay-form";
import { CopyButton } from "../../copy-button";
import { WhatsAppButton } from "../../whatsapp-button";
import { Icon } from "../../icons";
import { Avatar, ErrorBanner, Header, TabBar } from "../../nav";
import { Hero } from "../../reward";

function StayPayment({ clientId, stayId, to, children }: { clientId: string; stayId: string; to: "none" | "open" | "paid"; children: string }) {
  return (
    <form action={setStayPayment}>
      <input type="hidden" name="client_id" value={clientId} />
      <input type="hidden" name="stay_id" value={stayId} />
      <button name="to" value={to} className="link">{children}</button>
    </form>
  );
}

export default async function ClientPage({ params, searchParams }: PageProps<"/clientes/[id]">) {
  const { id } = await params;
  const { erro } = await searchParams;
  const supabase = await supabaseServer();

  const [{ data: client }, { data: summary }, { data: pets }, { data: amounts }, { data: settings }] =
    await Promise.all([
      supabase.from("clients").select("*").eq("id", id).maybeSingle(),
      supabase.rpc("my_loyalty_summary", { p_client_id: id }),
      supabase.from("pets").select("*").eq("client_id", id).order("created_at"),
      supabase.from("stays").select("id, amount_cents").eq("client_id", id),
      supabase.from("settings").select("daily_rate_cents").maybeSingle(),
    ]);
  if (!client || !summary) notFound();

  const card = summary as Card;
  const cardUrl = `${await siteOrigin()}/c/${client.public_token}`;
  const message =
    `Oi, ${client.name}! Seu cartão fidelidade da ${card.business_name}: ` +
    (card.credits > 0
      ? `você tem ${card.credits === 1 ? "1 diária grátis" : `${card.credits} diárias grátis`} para a próxima hospedagem! 🎁 `
      : `${card.progress}/${card.nights_per_reward} diárias, faltam ${card.missing} para a grátis. `) +
    cardUrl;
  // data de hoje no horário de Brasília (não em UTC)
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const stays = card.stays;
  // valor cobrado de cada hospedagem (null = registrada antes da calculadora)
  const amountOf = new Map<string, number | null>(
    ((amounts ?? []) as { id: string; amount_cents: number | null }[]).map((a) => [a.id, a.amount_cents]),
  );
  const canCharge = paymentsEnabled();
  const rateCents: number = settings?.daily_rate_cents ?? 0;

  return (
    <>
      <Header title="Cliente" back={{ href: "/", label: "Clientes" }} />
      <main className="page">
        <ErrorBanner message={erro as string | undefined} />

        <section className="card">
          <div className="item profile">
            <Avatar name={client.name} />
            <span className="item-main">
              <h2>{client.name}</h2>
              <span className="muted small">{plural(card.total_nights, "diária", "diárias")} no total</span>
            </span>
          </div>
          <Hero card={card} />
          <div className="actions">
            <CopyButton text={cardUrl} />
            <a className="button" href={cardUrl} target="_blank" rel="noreferrer">Ver cartão</a>
            <WhatsAppButton phone={client.phone} message={message} />
          </div>
        </section>

        <section className="card">
          <h2>Nova hospedagem</h2>
          <StayForm
            key={`${stays.length}-${stays[0]?.id ?? ""}`}
            clientId={id}
            today={today}
            defaultPets={Math.max(1, pets?.length ?? 1)}
            mode={card.count_mode}
            nightsPerReward={card.nights_per_reward}
            rateCents={rateCents}
            canCharge={canCharge}
            history={stays.map((st) => ({ check_in: st.check_in, nights: st.nights }))}
          />
        </section>

        <section className="card">
          <h2>Histórico</h2>
          {stays.length ? (
            <ul className="plain stay-list">
              {stays.map((st) => (
                <li key={st.id}>
                  <span className="stay-main">
                    <span>{formatDate(st.check_in)} → {formatDate(st.check_out)}</span>
                    <span className="stay-chips">
                      <span className="chip">{plural(st.nights, "diária", "diárias")}</span>
                      {(st.free_dates ?? []).map((d) => (
                        <span key={d} className="chip gift" title="Diária grátis">🎁 {formatDay(d)}</span>
                      ))}
                      {st.free > 0 && <span className="chip">cobrar {st.paid}</span>}
                      {st.payment_status === "paid" && <span className="chip ok">pago ✓</span>}
                      {st.payment_status === "open" && <span className="chip">aguardando pagamento</span>}
                      {st.payment_status !== "paid" && (st.received_cents ?? 0) > 0 && (
                        <span className="chip ok">recebido {formatBRL(st.received_cents!)}</span>
                      )}
                    </span>
                    <details className="amount">
                      <summary>
                        {amountOf.get(st.id) == null ? (
                          <span className="muted small">sem valor ✎</span>
                        ) : (
                          <span className="money">{formatBRL(amountOf.get(st.id)!)} ✎</span>
                        )}
                      </summary>
                      <form action={updateStayAmount} className="row">
                        <input type="hidden" name="client_id" value={id} />
                        <input type="hidden" name="stay_id" value={st.id} />
                        <input
                          name="amount" inputMode="decimal" aria-label="Valor cobrado"
                          defaultValue={centsToInput(amountOf.get(st.id) ?? (rateCents > 0 ? st.paid * rateCents : null))}
                        />
                        <button className="button">Salvar</button>
                      </form>
                      {canCharge && (
                        <div className="row wrap">
                          {(st.payment_status ?? "none") === "none" && (amountOf.get(st.id) ?? 0) > 0 && <StayPayment clientId={id} stayId={st.id} to="open">cobrar pelo app</StayPayment>}
                          {st.payment_status !== "paid" && <StayPayment clientId={id} stayId={st.id} to="paid">marcar como pago</StayPayment>}
                          {st.payment_status === "open" && <StayPayment clientId={id} stayId={st.id} to="none">não cobrar</StayPayment>}
                          {st.payment_status === "paid" && <StayPayment clientId={id} stayId={st.id} to="none">desfazer pago</StayPayment>}
                        </div>
                      )}
                    </details>
                  </span>
                  <form action={deleteStay}>
                    <input type="hidden" name="client_id" value={id} />
                    <input type="hidden" name="stay_id" value={st.id} />
                    <button className="icon-button quiet" aria-label="Apagar hospedagem"><Icon name="apagar" size={20} /></button>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Nenhuma hospedagem ainda.</p>
          )}
        </section>

        <section className="card">
          <h2>Pets</h2>
          <ul className="plain">
            {pets?.map((p) => (
              <li key={p.id} className="row between">
                <span>🐾 {p.name}{p.species && <span className="muted small"> · {p.species}</span>}</span>
                <form action={deletePet}>
                  <input type="hidden" name="client_id" value={id} />
                  <input type="hidden" name="pet_id" value={p.id} />
                  <button className="icon-button quiet" aria-label={`remover ${p.name}`}><Icon name="apagar" size={20} /></button>
                </form>
              </li>
            ))}
          </ul>
          <form action={addPet} className="row wrap top-gap">
            <input type="hidden" name="client_id" value={id} />
            <input name="name" placeholder="Nome do pet" required />
            <input name="species" placeholder="Espécie (opcional)" />
            <button className="button">Adicionar</button>
          </form>
        </section>

        <details className="card">
          <summary>Dados do cliente</summary>
          <form action={updateClient} className="form">
            <input type="hidden" name="client_id" value={id} />
            <label>
              Nome do tutor
              <input name="name" required defaultValue={client.name} />
            </label>
            <label>
              WhatsApp
              <input name="phone" inputMode="tel" defaultValue={client.phone ?? ""} />
            </label>
            <label>
              Observações
              <textarea name="notes" rows={2} defaultValue={client.notes ?? ""} />
            </label>
            <button className="primary">Salvar</button>
          </form>
          <form action={deleteClient} className="row top-gap">
            <input type="hidden" name="client_id" value={id} />
            <label className="inline small">
              <input type="checkbox" required /> Confirmo
            </label>
            <button className="link danger">Excluir cliente e todo o histórico</button>
          </form>
        </details>
      </main>
      <TabBar active="clientes" />
    </>
  );
}
