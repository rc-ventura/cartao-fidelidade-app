// Contas da aba Financeiro: o que entrou pelo app (hospedagens registradas aqui), pelo Petlove
// (resumos importados dos prints) e o consolidado, por mês e no ano.
// Sem imports: também é testado direto pelo Node (tests/unit).

export type AppStayMoney = {
  check_in: string; // a hospedagem entra no mês da ENTRADA
  amount_cents: number | null; // null = sem valor registrado
  units: number; // diárias
};

export type PetloveReport = {
  id?: string;
  period_kind: "month" | "year";
  year: number;
  month: number; // 1..12, ou 0 quando é o ano inteiro
  net_cents: number;
  gross_cents?: number | null;
  fees_cents?: number | null;
  services_count?: number | null;
};

/** Uma reserva do Petlove (print da tela "Detalhes"). Entra no mês da entrada. */
export type PetloveBooking = {
  id?: string;
  code: string;
  check_in: string; // AAAA-MM-DD
  nights?: number | null;
  pets_count?: number | null;
  gross_cents?: number | null; // "Total da hospedagem"
  net_cents: number; // "Total a receber"
};

export type MonthRow = {
  month: number; // 1..12
  app: number; // centavos
  appUnits: number; // diárias no app
  appStays: number;
  petlove: number | null; // null = nada do Petlove nesse mês
  /** De onde veio o Petlove do mês: resumo do mês digitado/importado, ou a soma das reservas. */
  petloveSource: "report" | "bookings" | null;
  petloveBookings: number; // reservas do Petlove com entrada no mês
  total: number;
};

export type YearSummary = {
  year: number;
  months: MonthRow[];
  app: number;
  appUnits: number;
  appStays: number;
  /** Petlove no ano: o print do ano, se houver; senão a soma dos prints de mês. null = nada importado. */
  petlove: number | null;
  /** Do total anual do Petlove, quanto não está em nenhum print de mês (só quando há print do ano). */
  petloveUnassigned: number;
  petloveSource: "year" | "months" | "none";
  total: number;
  missingAmount: number; // hospedagens do ano sem valor
  /** Reservas do Petlove no ano com bruto conhecido: quanto o Petlove ficou (taxa). */
  petloveFees: { gross: number; net: number; bookings: number };
};

export const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const MONTHS_FULL = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

export function summarizeYear(
  year: number,
  stays: AppStayMoney[],
  reports: PetloveReport[],
  bookings: PetloveBooking[] = [],
): YearSummary {
  const months: MonthRow[] = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1, app: 0, appUnits: 0, appStays: 0, petlove: null, petloveSource: null, petloveBookings: 0, total: 0,
  }));
  let missingAmount = 0;

  for (const s of stays) {
    const [y, m] = s.check_in.slice(0, 7).split("-").map(Number);
    if (y !== year || !(m >= 1 && m <= 12)) continue;
    const row = months[m - 1];
    row.appStays += 1;
    row.appUnits += s.units;
    if (s.amount_cents === null || s.amount_cents === undefined) missingAmount += 1;
    else row.app += s.amount_cents;
  }

  let yearReport: PetloveReport | undefined;
  for (const r of reports) {
    if (r.year !== year) continue;
    if (r.period_kind === "year") yearReport = r;
    else if (r.month >= 1 && r.month <= 12) {
      months[r.month - 1].petlove = r.net_cents;
      months[r.month - 1].petloveSource = "report";
    }
  }

  // Reservas: somam no mês da entrada. Se o mês tem um resumo próprio, o resumo vale (não soma duas vezes).
  const fees = { gross: 0, net: 0, bookings: 0 };
  const byMonth = Array.from({ length: 12 }, () => 0);
  for (const b of bookings) {
    const [y, m] = b.check_in.slice(0, 7).split("-").map(Number);
    if (y !== year || !(m >= 1 && m <= 12)) continue;
    months[m - 1].petloveBookings += 1;
    byMonth[m - 1] += b.net_cents;
    if (b.gross_cents != null && b.gross_cents >= b.net_cents) {
      fees.gross += b.gross_cents;
      fees.net += b.net_cents;
      fees.bookings += 1;
    }
  }
  for (const row of months) {
    if (row.petloveSource === null && row.petloveBookings > 0) {
      row.petlove = byMonth[row.month - 1];
      row.petloveSource = "bookings";
    }
  }

  for (const row of months) row.total = row.app + (row.petlove ?? 0);

  const app = months.reduce((a, r) => a + r.app, 0);
  const monthsPetlove = months.reduce((a, r) => a + (r.petlove ?? 0), 0);
  const anyMonth = months.some((r) => r.petlove !== null);
  const petlove = yearReport ? yearReport.net_cents : anyMonth ? monthsPetlove : null;

  return {
    year,
    months,
    app,
    appUnits: months.reduce((a, r) => a + r.appUnits, 0),
    appStays: months.reduce((a, r) => a + r.appStays, 0),
    petlove,
    petloveUnassigned: yearReport ? Math.max(0, yearReport.net_cents - monthsPetlove) : 0,
    petloveSource: yearReport ? "year" : anyMonth ? "months" : "none",
    total: app + (petlove ?? 0),
    missingAmount,
    petloveFees: fees,
  };
}

/** Parte de `part` em `total`, em % inteiro (0 quando total = 0). */
export function share(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

const MONTH_ABBR: Record<string, number> = {
  jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12,
};

/**
 * Data como o Petlove mostra ("18 out", "28 dez", "03/01", "18 out 2026") → "AAAA-MM-DD".
 * Sem ano no print: a data mais perto de `today` (até 2 meses à frente; senão é do ano passado,
 * e uma data de janeiro vista no fim de dezembro é do ano que vem). null se não entender.
 */
export function parseDayMonth(text: string | null | undefined, today: string): string | null {
  if (!text) return null;
  const t = text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  let day: number, month: number, year: number | null = null;
  let m = t.match(/(\d{1,2})\s*(?:de\s+)?([a-z]{3})[a-z]*\.?(?:\s*(?:de\s+)?(\d{4}))?/);
  if (m && MONTH_ABBR[m[2]]) {
    day = Number(m[1]);
    month = MONTH_ABBR[m[2]];
    year = m[3] ? Number(m[3]) : null;
  } else if ((m = t.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/))) {
    day = Number(m[1]);
    month = Number(m[2]);
    year = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : null;
  } else return null;

  const [ty, tm, td] = today.split("-").map(Number);
  if (year === null) {
    year = ty;
    const ahead = (month - tm) * 31 + (day - td);
    if (ahead > 62) year -= 1; // "28 dez" visto em janeiro: ano passado
    else if (ahead < -300) year += 1; // "03 jan" visto no fim de dezembro: ano que vem
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day || year < 2000 || year > 2100) return null;
  return d.toISOString().slice(0, 10);
}
