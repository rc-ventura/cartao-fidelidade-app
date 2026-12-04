import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { formatDate, plural, type Card } from "@/lib/types";
import {
  addPet, addStay, deleteClient, deletePet, deleteRedemption, deleteStay, redeem, updateClient,
} from "../../actions";
import { CopyButton } from "../../copy-button";
import { ErrorBanner, Nav } from "../../nav";
import { Stamps } from "../../stamps";

async function siteOrigin() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

function whatsappLink(phone: string | null, text: string) {
  const digits = (phone ?? "").replace(/\D/g, "");
  const number = digits && !digits.startsWith("55") ? `55${digits}` : digits;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

export default async function ClientPage({ params, searchParams }: PageProps<"/clientes/[id]">) {
  const { id } = await params;
  const { erro } = await searchParams;
  const supabase = await supabaseServer();

  const [{ data: client }, { data: summary }, { data: pets }, { data: stays }, { data: redemptions }] =
    await Promise.all([
      supabase.from("clients").select("*").eq("id", id).maybeSingle(),
      supabase.rpc("my_loyalty_summary", { p_client_id: id }),
      supabase.from("pets").select("*").eq("client_id", id).order("created_at"),
      supabase.from("stays").select("*").eq("client_id", id).order("check_in", { ascending: false }),
      supabase.from("redemptions").select("*").eq("client_id", id).order("redeemed_on", { ascending: false }),
    ]);
  if (!client || !summary) notFound();

  const card = summary as Card;
  const cardUrl = `${await siteOrigin()}/c/${client.public_token}`;
  const message =
    `Oi, ${client.name}! Seu cartão fidelidade da ${card.business_name}: ` +
    (card.available > 0
      ? `você tem ${plural(card.available, "diária grátis", "diárias grátis")}! 🎁 `
      : `${card.progress}/${card.nights_per_reward} diárias, faltam ${card.missing} para a grátis. `) +
    cardUrl;
  const today = new Date().toISOString().slice(0, 10);
  const perPet = card.count_mode === "pet";

  return (
    <>
      <Nav />
      <main className="page">
        <Link href="/" className="muted small">← Clientes</Link>
        <h1>{client.name}</h1>
        <ErrorBanner message={erro as string | undefined} />

        <section className="card">
          <Stamps card={card} />
          <p className="center">
            {plural(card.total_nights, "diária", "diárias")} no total.{" "}
            {card.available > 0
              ? `🎁 ${plural(card.available, "diária grátis disponível", "diárias grátis disponíveis")}.`
              : `Faltam ${plural(card.missing, "diária", "diárias")} para a próxima grátis.`}
          </p>
          <div className="row wrap center-row">
            <CopyButton text={cardUrl} />
            <a className="button" href={whatsappLink(client.phone, message)} target="_blank" rel="noreferrer">
              Enviar no WhatsApp
            </a>
            <a className="button" href={cardUrl} target="_blank" rel="noreferrer">Ver cartão</a>
          </div>
          {card.available > 0 && (
            <form action={redeem} className="row center-row top-gap">
              <input type="hidden" name="client_id" value={id} />
              <button className="primary">Marcar diária grátis como usada</button>
            </form>
          )}
        </section>

        <section className="card">
          <h2>Registrar hospedagem</h2>
          <form action={addStay} className="form grid">
            <input type="hidden" name="client_id" value={id} />
            <label>
              Entrada
              <input type="date" name="check_in" required defaultValue={today} />
            </label>
            <label>
              Saída
              <input type="date" name="check_out" required />
            </label>
            <label>
              Pets nesta estadia
              <input type="number" name="pets_count" min={1} defaultValue={Math.max(1, pets?.length ?? 1)} />
            </label>
            <label className="full">
              Observação
              <input name="notes" placeholder="opcional" />
            </label>
            <button className="primary full">Registrar</button>
          </form>
          <p className="muted small">
            Cada noite conta 1 diária{perPet ? " por pet" : ", não importa quantos pets"}. Mude em Ajustes.
          </p>
        </section>

        <section className="card">
          <h2>Hospedagens</h2>
          {stays?.length ? (
            <ul className="plain">
              {stays.map((s) => {
                const nights =
                  (Date.parse(s.check_out) - Date.parse(s.check_in)) / 86_400_000 * (perPet ? s.pets_count : 1);
                return (
                  <li key={s.id} className="row between">
                    <span>
                      {formatDate(s.check_in)} → {formatDate(s.check_out)} ·{" "}
                      <strong>{plural(nights, "diária", "diárias")}</strong>
                      {s.notes && <span className="muted small"> · {s.notes}</span>}
                    </span>
                    <form action={deleteStay}>
                      <input type="hidden" name="client_id" value={id} />
                      <input type="hidden" name="stay_id" value={s.id} />
                      <button className="link danger" aria-label="Apagar hospedagem">apagar</button>
                    </form>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="muted">Nenhuma hospedagem registrada.</p>
          )}
          {redemptions?.length ? (
            <>
              <h3>Diárias grátis usadas</h3>
              <ul className="plain">
                {redemptions.map((r) => (
                  <li key={r.id} className="row between">
                    <span>🎁 {formatDate(r.redeemed_on)}</span>
                    <form action={deleteRedemption}>
                      <input type="hidden" name="client_id" value={id} />
                      <input type="hidden" name="redemption_id" value={r.id} />
                      <button className="link danger">desfazer</button>
                    </form>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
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
                  <button className="link danger">remover</button>
                </form>
              </li>
            ))}
          </ul>
          <form action={addPet} className="row wrap">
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
    </>
  );
}
