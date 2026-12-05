import Link from "next/link";
import { supabaseServer } from "@/lib/supabase";
import type { CardWithId } from "@/lib/types";
import { Nav } from "./nav";

export default async function Home() {
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("my_cards");
  // quem tem a próxima diária grátis vem primeiro
  const cards = ((data ?? []) as CardWithId[]).sort((a, b) => Number(b.next_is_free) - Number(a.next_is_free));

  return (
    <>
      <Nav />
      <main className="page">
        <div className="row between">
          <h1>Clientes</h1>
          <Link href="/clientes/novo" className="button primary">+ Novo cliente</Link>
        </div>
        {cards.length === 0 ? (
          <p className="muted">Nenhum cliente ainda. Cadastre o primeiro.</p>
        ) : (
          <ul className="list">
            {cards.map((c) => (
              <li key={c.id}>
                <Link href={`/clientes/${c.id}`} className="card client-row">
                  <div>
                    <strong>{c.client_name}</strong>
                    <span className="muted small">
                      {c.pets.length ? c.pets.join(", ") : "sem pets cadastrados"}
                    </span>
                  </div>
                  <div className="right">
                    {c.next_is_free ? (
                      <span className="badge gift" role="img" aria-label="Próxima diária grátis">🎁</span>
                    ) : null}
                    <span className="mini-ring">
                      {c.progress}/{c.nights_per_reward}
                    </span>
                  </div>
                  <div className="bar">
                    <span style={{ width: `${(c.progress / c.nights_per_reward) * 100}%` }} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
