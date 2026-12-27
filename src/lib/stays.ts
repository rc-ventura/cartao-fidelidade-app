export const STAY_TABS = [
  { id: "andamento", label: "Em andamento", empty: "Nenhum pet hospedado agora." },
  { id: "proximas", label: "Próximas", empty: "Nenhuma hospedagem marcada." },
  { id: "concluidas", label: "Concluídas", empty: "Nenhuma hospedagem concluída." },
] as const;

export type StayTab = (typeof STAY_TABS)[number]["id"];

/** Situação da hospedagem hoje (datas AAAA-MM-DD). O dia da saída ainda conta como em andamento. */
export function stayTab(s: { check_in: string; check_out: string }, today: string): StayTab {
  if (s.check_in.slice(0, 10) > today) return "proximas";
  return s.check_out.slice(0, 10) < today ? "concluidas" : "andamento";
}
