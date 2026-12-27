import Link from "next/link";
import { supabaseServer } from "@/lib/supabase";
import type { CardWithId } from "@/lib/types";
import { ClientList } from "./client-list";
import { Icon } from "./icons";
import { Header, TabBar } from "./nav";

export default async function Home() {
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("my_cards");
  // quem tem a próxima diária grátis vem primeiro
  const cards = ((data ?? []) as CardWithId[]).sort((a, b) => (b.credits ?? 0) - (a.credits ?? 0));

  return (
    <>
      <Header
        title="Clientes"
        action={<Link href="/clientes/novo" className="icon-button" aria-label="Novo cliente"><Icon name="novo" /></Link>}
      />
      <main className="page">
        {cards.length === 0 ? (
          <div className="empty">
            <p className="muted">Nenhum cliente ainda.</p>
            <Link href="/clientes/novo" className="button primary">Cadastrar o primeiro</Link>
          </div>
        ) : (
          <ClientList
            clients={cards.map((c) => ({
              id: c.id, name: c.client_name, pets: c.pets, credits: c.credits ?? 0, progress: c.progress, goal: c.nights_per_reward,
            }))}
          />
        )}
      </main>
      <TabBar active="clientes" />
    </>
  );
}
