// Calculadora de preço da hospedagem e formatação de dinheiro.
// Sem imports: também é testado direto pelo Node (tests/unit).
// Repete no navegador a mesma regra de loyalty_summary (supabase/schema.sql) para mostrar o preço
// ANTES de salvar; o banco continua sendo a fonte da verdade da fidelidade.

export type CountModeLike = "stay" | "pet";

/** Noites entre duas datas ISO (aaaa-mm-dd). 0 se a saída não for depois da entrada. */
export function nightsBetween(checkIn: string, checkOut: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(checkIn) || !/^\d{4}-\d{2}-\d{2}$/.test(checkOut)) return 0;
  const ms = Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`);
  const n = Math.round(ms / 86_400_000);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Diárias que a estadia conta (por pet: noites x pets; por estadia: noites). */
export function stayUnits(nights: number, pets: number, mode: CountModeLike): number {
  return nights * (mode === "pet" ? Math.max(1, pets) : 1);
}

/**
 * Quantas diárias da nova hospedagem saem grátis e quantas são cobradas, considerando o histórico.
 * `history`: hospedagens já salvas (data de entrada e diárias). A nova entra na ordem pela data de entrada
 * (empate: depois das que já existem, como no banco).
 */
export function previewStay(
  history: { check_in: string; nights: number }[],
  next: { check_in: string; units: number },
  nightsPerReward: number,
): { free: number; paid: number } {
  const n = Math.max(1, nightsPerReward);
  const all = [
    ...history.map((h, i) => ({ check_in: h.check_in.slice(0, 10), units: h.nights, order: i, isNew: false })),
    { check_in: next.check_in, units: next.units, order: history.length, isNew: true },
  ].sort((a, b) => (a.check_in < b.check_in ? -1 : a.check_in > b.check_in ? 1 : a.order - b.order));

  let credits = 0;
  let progress = 0;
  for (const s of all) {
    const free = Math.min(credits, s.units);
    const paid = s.units - free;
    credits -= free;
    progress += paid;
    credits += Math.floor(progress / n);
    progress %= n;
    if (s.isNew) return { free, paid };
  }
  return { free: 0, paid: next.units };
}

/** Centavos -> "R$ 1.234,56" */
export function formatBRL(cents: number): string {
  const neg = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const reais = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const cent = String(abs % 100).padStart(2, "0");
  return `${neg ? "-" : ""}R$ ${reais},${cent}`;
}

/** Centavos -> "1234,56" (para preencher campo de formulário) */
export function centsToInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "";
  return formatBRL(cents).replace("R$ ", "").replace(/\./g, "");
}

/**
 * Lê um valor em reais como digitado ou como aparece num print e devolve centavos.
 * Aceita "150", "150,5", "150,50", "1.234,56", "R$ 1.234,56", "1234.56", "1,234.56".
 * Devolve null se vazio ou ilegível.
 */
export function parseBRL(input: string | null | undefined): number | null {
  let s = String(input ?? "")
    .replace(/R\$|\s|\u00a0/gi, "")
    .replace(/^-/, "");
  if (!s) return null;
  if (!/^[\d.,]+$/.test(s)) return null;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  const decimalSep =
    lastComma > lastDot
      ? s.length - lastComma - 1 <= 2 ? "," : null
      : lastDot > lastComma
        ? s.length - lastDot - 1 <= 2 && (s.match(/\./g) ?? []).length === 1 ? "." : null
        : null;
  if (decimalSep) {
    const i = s.lastIndexOf(decimalSep);
    s = s.slice(0, i).replace(/[.,]/g, "") + "." + s.slice(i + 1);
  } else {
    s = s.replace(/[.,]/g, "");
  }
  const v = Number(s);
  if (!Number.isFinite(v)) return null;
  return Math.round(v * 100);
}
