import type { Card } from "@/lib/types";

const Paw = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" width="60%" height="60%">
    <g fill="currentColor">
      <ellipse cx="6" cy="9" rx="2.2" ry="2.8" />
      <ellipse cx="10" cy="5.5" rx="2.2" ry="2.8" />
      <ellipse cx="14" cy="5.5" rx="2.2" ry="2.8" />
      <ellipse cx="18" cy="9" rx="2.2" ry="2.8" />
      <path d="M12 11c-3.5 0-6.5 4-6.5 6.5 0 2 1.6 3 3.4 3 1.4 0 2.1-.7 3.1-.7s1.7.7 3.1.7c1.8 0 3.4-1 3.4-3C18.5 15 15.5 11 12 11z" />
    </g>
  </svg>
);

export function Stamps({ card }: { card: Card }) {
  // Cartão completo com prêmio pendente: mostra todos os carimbos cheios.
  const filledCount = card.available > 0 && card.progress === 0 ? card.nights_per_reward : card.progress;
  const slots = Array.from({ length: card.nights_per_reward }, (_, i) => i < filledCount);
  return (
    <div
      className="stamps"
      role="img"
      aria-label={`${filledCount} de ${card.nights_per_reward} carimbos`}
    >
      {slots.map((filled, i) => (
        <span key={i} className={filled ? "stamp filled" : "stamp"}>
          {filled ? <Paw /> : i + 1}
        </span>
      ))}
      <span className="stamp reward" title="Diária grátis">
        🎁
      </span>
    </div>
  );
}
