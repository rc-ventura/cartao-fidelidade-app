import Link from "next/link";
import { supabaseServer } from "@/lib/supabase";
import type { CardWithId } from "@/lib/types";
import { Nav } from "./nav";

export default async function Home() {
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("my_cards");
  const cards = (data ?? []) as CardWithId[];
  const withReward = cards.filter((c) => c.next_is_free).length;

  return (
    <>
      <Nav />
      <main className="page">
        <div className="row between">
          <h1>Clientes</h1>
          <Link href="/clientes/novo" className="button primary">+ Novo cliente</Link>
        </div>
        {withReward > 0 && (
          <p className="notice">🎁 {withReward} cliente(s) com a próxima diária grátis.</p>
        )}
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
                    <span className="progress-text">
                      {c.progress}/{c.nights_per_reward}
                    </span>
                    {c.next_is_free && <span className="badge">🎁 próxima grátis</span>}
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
