export type CountMode = "stay" | "pet";

export type Stay = {
  id: string;
  check_in: string;
  check_out: string;
  nights: number; // diárias da estadia (já considera o modo por pet)
  free: number; // diárias grátis dentro da estadia
  paid: number; // diárias a cobrar
  free_dates: string[]; // noites em que caiu a diária grátis
  // Pagamento pelo app (ausentes se o banco ainda não tem a migração)
  payment_status?: "none" | "open" | "paid";
  charge_cents?: number | null; // total da cobrança em aberto
  received_cents?: number; // quanto já entrou pelo Mercado Pago
};

export type Card = {
  client_name: string;
  business_name: string;
  count_mode: CountMode;
  nights_per_reward: number; // diárias pagas antes da grátis
  total_nights: number;
  free_total: number; // grátis ganhas no total
  credits: number; // saldo de grátis para a próxima hospedagem
  progress: number; // carimbos do ciclo atual (0..N)
  missing: number;
  next_is_free: boolean; // há saldo (credits > 0)
  pets: string[];
  stays: Stay[];
};

export type CardWithId = Card & { id: string; phone: string | null };

export function formatDate(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/** "2026-11-10" -> "10/11" */
export function formatDay(iso: string) {
  const [, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}`;
}

/** "noite de 10/11" ou "noites de 10/11 e 12/11" */
export function freeNightsLabel(dates: string[]) {
  const d = dates.map(formatDay);
  return d.length === 1 ? `noite de ${d[0]}` : `noites de ${d.slice(0, -1).join(", ")} e ${d[d.length - 1]}`;
}
