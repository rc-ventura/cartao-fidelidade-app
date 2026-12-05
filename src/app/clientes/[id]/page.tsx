import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { formatDate, formatDay, plural, type Card } from "@/lib/types";
import { addPet, addStay, deleteClient, deletePet, deleteStay, updateClient } from "../../actions";
import { CopyButton } from "../../copy-button";
import { WhatsAppButton } from "../../whatsapp-button";
import { ErrorBanner, Nav } from "../../nav";
import { Hero } from "../../reward";

// Endereço do link que vai para o cliente. Precisa ser o site PÚBLICO: as prévias da Vercel (…-git-…vercel.app)
// pedem login da Vercel, então preferimos o domínio de produção, mesmo quando o painel é aberto numa prévia.
async function siteOrigin() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

export default async function ClientPage({ params, searchParams }: PageProps<"/clientes/[id]">) {
  const { id } = await params;
  const { erro } = await searchParams;
  const supabase = await supabaseServer();

  const [{ data: client }, { data: summary }, { data: pets }] =
    await Promise.all([
      supabase.from("clients").select("*").eq("id", id).maybeSingle(),
      supabase.rpc("my_loyalty_summary", { p_client_id: id }),
      supabase.from("pets").select("*").eq("client_id", id).order("created_at"),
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

  return (
    <>
      <Nav />
      <main className="page">
        <Link href="/" className="muted small">← Clientes</Link>
        <h1>{client.name}</h1>
        <ErrorBanner message={erro as string | undefined} />

        <section className="card">
          <Hero card={card} />
          <p className="center muted small top-gap">{plural(card.total_nights, "diária", "diárias")}</p>
          <div className="actions">
            <CopyButton text={cardUrl} />
            <WhatsAppButton phone={client.phone} message={message} />
            <a className="button" href={cardUrl} target="_blank" rel="noreferrer">Ver cartão</a>
          </div>
        </section>

        <section className="card">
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
              Pets
              <input type="number" name="pets_count" min={1} max={10} defaultValue={Math.max(1, pets?.length ?? 1)} />
            </label>
            <label className="full">
              Observação
              <input name="notes" placeholder="opcional" />
            </label>
            <button className="primary full">Registrar</button>
          </form>
        </section>

        <section className="card">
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
                    </span>
                  </span>
                  <form action={deleteStay}>
                    <input type="hidden" name="client_id" value={id} />
                    <input type="hidden" name="stay_id" value={st.id} />
                    <button className="link danger" aria-label="Apagar hospedagem">apagar</button>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted center">Nenhuma hospedagem ainda.</p>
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
