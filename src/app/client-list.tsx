"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "./icons";
import { Avatar } from "./nav";

export type ClientItem = { id: string; name: string; pets: string[]; credits: number; progress: number; goal: number };

// "José" encontra com "jose"
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function ClientList({ clients }: { clients: ClientItem[] }) {
  const [query, setQuery] = useState("");
  const [onlyFree, setOnlyFree] = useState(false);
  const q = plain(query.trim());
  const shown = clients.filter((c) => (!onlyFree || c.credits > 0) && plain([c.name, ...c.pets].join(" ")).includes(q));

  return (
    <>
      <div className="search">
        <Icon name="buscar" size={20} />
        <input type="search" aria-label="Buscar por tutor ou pet" placeholder="Buscar por tutor ou pet" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="pills">
        <button type="button" className="pill" aria-pressed={!onlyFree} onClick={() => setOnlyFree(false)}>Todos</button>
        <button type="button" className="pill" aria-pressed={onlyFree} onClick={() => setOnlyFree(true)}>Com diária grátis</button>
      </div>
      {shown.length === 0 && <p className="muted center">Nenhum cliente encontrado.</p>}
      <ul className="list">
        {shown.map((c) => (
          <li key={c.id}>
            <Link href={`/clientes/${c.id}`} className="card item">
              <Avatar name={c.name} />
              <span className="item-main">
                <strong>{c.name}</strong>
                <span className="muted small">{c.pets.length ? c.pets.join(", ") : "sem pets cadastrados"}</span>
              </span>
              {c.credits > 0 && (
                <span className="chip gift" role="img" aria-label={`${c.credits} diária(s) grátis`}>🎁 {c.credits}</span>
              )}
              <span className="count">{c.progress}/{c.goal}</span>
              <Icon name="abrir" size={18} />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
