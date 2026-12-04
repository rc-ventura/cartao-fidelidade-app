export type CountMode = "stay" | "pet";

export type Card = {
  client_name: string;
  business_name: string;
  count_mode: CountMode;
  nights_per_reward: number;
  total_nights: number;
  earned: number;
  redeemed: number;
  available: number;
  progress: number;
  missing: number;
  pets: string[];
  stays: { check_in: string; check_out: string; nights: number }[];
};

export type CardWithId = Card & { id: string; phone: string | null };

export function formatDate(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}
