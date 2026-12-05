import type { Card } from "@/lib/types";

// Anel com N segmentos: cada diária paga acende um. Quando completa, o presente ao lado acende.
function arc(c: number, r: number, from: number, to: number) {
  const p = (a: number) => {
    const rad = ((a - 90) * Math.PI) / 180;
    return `${(c + r * Math.cos(rad)).toFixed(2)} ${(c + r * Math.sin(rad)).toFixed(2)}`;
  };
  return `M${p(from)} A${r} ${r} 0 0 1 ${p(to)}`;
}

export function Ring({ card, size = 124 }: { card: Card; size?: number }) {
  const n = card.nights_per_reward;
  const c = size / 2;
  const r = c - 9;
  const step = 360 / n;
  const gap = n > 1 ? 9 : 0;
  return (
    <div
      className="ring"
      style={{ width: size, height: size }}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={n}
      aria-valuenow={card.progress}
      aria-label={`${card.progress} de ${n} diárias`}
    >
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        {Array.from({ length: n }, (_, i) => (
          <path
            key={i}
            d={arc(c, r, i * step + gap / 2, (i + 1) * step - gap / 2)}
            className={i < card.progress ? "arc on" : "arc"}
          />
        ))}
      </svg>
      <div className="ring-num" aria-hidden="true">
        <strong>{card.progress}</strong>
        <span>/{n}</span>
      </div>
    </div>
  );
}

/** Progresso (anel) → presente. O presente só acende quando a próxima diária é grátis. */
export function Hero({ card, size }: { card: Card; size?: number }) {
  const credits = card.credits ?? 0;
  const ready = credits > 0;
  return (
    <div className="hero">
      <Ring card={card} size={size} />
      <span className="hero-arrow" aria-hidden="true">›</span>
      <div
        className={ready ? "giftbox ready" : "giftbox"}
        role="img"
        aria-label={
          ready
            ? `${credits} ${credits === 1 ? "diária grátis" : "diárias grátis"} na próxima hospedagem`
            : `Faltam ${card.missing} ${card.missing === 1 ? "diária" : "diárias"} para a grátis`
        }
      >
        <span className="giftbox-icon" aria-hidden="true">🎁</span>
        {ready && <span className="giftbox-count" aria-hidden="true">{credits}</span>}
      </div>
    </div>
  );
}
