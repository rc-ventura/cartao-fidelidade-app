// Contas do pagamento (sem rede): o que o cliente pode pagar em cada hospedagem.

/** "full" = tudo de uma vez, "half" = 50% agora, "rest" = o que falta depois da metade. */
export type PayPart = "full" | "half" | "rest";
export type PayOption = { part: PayPart; cents: number };

/** Opções para uma cobrança em aberto. Total ímpar: a 1ª metade leva o centavo a mais. */
export function payOptions(totalCents: number, receivedCents: number): PayOption[] {
  const missing = totalCents - receivedCents;
  if (totalCents <= 0 || missing <= 0) return [];
  if (receivedCents > 0) return [{ part: "rest", cents: missing }];
  if (totalCents < 2) return [{ part: "full", cents: totalCents }];
  return [{ part: "full", cents: totalCents }, { part: "half", cents: Math.ceil(totalCents / 2) }];
}

export type PaymentResult = "aprovado" | "pendente" | "falhou";

/** Situação do Mercado Pago -> recado para o cliente. */
export function paymentResult(status: string | undefined): PaymentResult {
  if (status === "approved") return "aprovado";
  return status === "pending" || status === "in_process" || status === "authorized" ? "pendente" : "falhou";
}

export const toCents = (reais: number | undefined) => Math.round((reais ?? 0) * 100);
