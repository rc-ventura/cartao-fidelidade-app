// Lê um print do app Petlove com o Claude (visão) e devolve um RASCUNHO.
// Nada é gravado aqui: o cuidador confere e corrige os números antes de salvar.
// Precisa de ANTHROPIC_API_KEY no servidor (Vercel → Settings → Environment Variables).
//
// Telas reais do Petlove (dez/2026):
// - Reservas → reserva → "Detalhes": código, datas, noites, pets, "Total da hospedagem" (bruto) e
//   "Total a receber" (líquido, já sem a taxa). É a que serve para o mês a mês. → rascunho de RESERVA
// - Pedidos → "Detalhes" com Aceitar/Recusar: igual, mas ainda não aceito → reserva com aviso
// - Mais → Pagamentos → "Financeiro": só o "Total recebido até hoje" (desde o início) → não dá para pôr num mês
// - Listas de pedidos/reservas: sem o valor líquido → pedir o print dos Detalhes
import Anthropic from "@anthropic-ai/sdk";
import { parseDayMonth } from "./finance";
import { formatBRL, parseBRL } from "./pricing";

export type PeriodDraft = {
  type: "period";
  period_kind: "month" | "year";
  year: number | null;
  month: number | null; // 1..12 quando é mês
  net_cents: number | null;
  gross_cents: number | null;
  fees_cents: number | null;
  services_count: number | null;
  notes: string;
};

export type BookingDraft = {
  type: "booking";
  code: string; // "ABC123" (sem #)
  check_in: string | null; // AAAA-MM-DD
  nights: number | null;
  pets_count: number | null;
  gross_cents: number | null; // "Total da hospedagem"
  net_cents: number | null; // "Total a receber"
  pending: boolean; // pedido ainda não aceito
  notes: string;
};

export type PetloveDraft = PeriodDraft | BookingDraft;

export const MODEL = "claude-opus-5-6";
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type ImageType = (typeof IMAGE_TYPES)[number];

export function aiEnabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

const text = { anyOf: [{ type: "string" }, { type: "null" }] };
const int = { anyOf: [{ type: "integer" }, { type: "null" }] };

// Os valores e datas vêm como TEXTO, do jeito que aparecem no print ("R$ 1.234,56", "18 out"); a conversão é feita aqui.
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "screen", "booking_code_text", "check_in_text", "nights", "pets",
    "period_kind", "year", "month", "net_text", "gross_text", "fees_text", "services_count", "notes",
  ],
  properties: {
    screen: { type: "string", enum: ["reserva", "pedido", "resumo_periodo", "total_ate_hoje", "lista", "outro"] },
    booking_code_text: text,
    check_in_text: text,
    nights: int,
    pets: int,
    period_kind: { type: "string", enum: ["month", "year", "unknown"] },
    year: int,
    month: int,
    net_text: text,
    gross_text: text,
    fees_text: text,
    services_count: int,
    notes: { type: "string" },
  },
} as const;

const PROMPT = `Esta imagem deve ser um print do app Petlove, visto pelo cuidador (anfitrião de pets).
Primeiro diga qual é a tela (screen):
- "reserva": a tela "Detalhes" de UMA reserva (código da reserva, datas, "Valor por noite", "Total da hospedagem", "Total a receber").
- "pedido": a mesma tela "Detalhes", mas de um pedido ainda não aceito (botões Aceitar / Orçar / Recusar, ou "Solicitação de reserva").
- "resumo_periodo": um resumo de ganhos de um mês ou de um ano, com o período escrito na tela.
- "total_ate_hoje": a tela "Financeiro" com "Total recebido até hoje" (acumulado desde o início).
- "lista": uma lista de pedidos, reservas ou pagamentos.
- "outro": qualquer outra coisa.
Depois extraia (use null no que não aparecer; nunca invente nem calcule valores):
- booking_code_text: o código da reserva, ex.: "#ABC123".
- check_in_text: só a PRIMEIRA data da reserva, como aparece, ex.: "18 out" ou "28 dez".
- nights: o número de "Período" (noites). pets: "Número de pets".
- gross_text: "Total da hospedagem" (ou "Hospedagem"), ou o bruto do período.
- net_text: "Total a receber" (o que o cuidador recebe). Copie sem o sinal de menos. Em "total_ate_hoje", o valor de "Total recebido até hoje". Em "resumo_periodo", o valor recebido no período.
- fees_text: a taxa/comissão em reais, só se aparecer. A linha "Repasse | Takerate" mostra o repasse ao cuidador, não a taxa: não a use aqui.
- period_kind, year, month, services_count: só para "resumo_periodo" (period_kind "unknown" nas outras telas).
- notes: uma frase curta em português com o que ficou em dúvida, ou "" se nada. Não inclua nomes de pessoas nem mensagens da conversa.`;

type Raw = {
  screen: "reserva" | "pedido" | "resumo_periodo" | "total_ate_hoje" | "lista" | "outro";
  booking_code_text: string | null;
  check_in_text: string | null;
  nights: number | null;
  pets: number | null;
  period_kind: "month" | "year" | "unknown";
  year: number | null;
  month: number | null;
  net_text: string | null;
  gross_text: string | null;
  fees_text: string | null;
  services_count: number | null;
  notes: string;
};

const inRange = (v: number | null, min: number, max: number) =>
  Number.isInteger(v) && v! >= min && v! <= max ? v : null;

/** "#abc123" → "ABC123" */
export function normalizeCode(text: string | null | undefined): string {
  return String(text ?? "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 40);
}

/** Converte a resposta do modelo no rascunho do formulário (validando cada campo). */
export function toDraft(raw: Raw, today: string): { ok: true; draft: PetloveDraft } | { ok: false; error: string } {
  const notes = String(raw.notes ?? "").slice(0, 300);
  const net = parseBRL(raw.net_text);
  switch (raw.screen) {
    case "reserva":
    case "pedido":
      return {
        ok: true,
        draft: {
          type: "booking",
          code: normalizeCode(raw.booking_code_text),
          check_in: parseDayMonth(raw.check_in_text, today),
          nights: inRange(raw.nights, 0, 365),
          pets_count: inRange(raw.pets, 1, 20),
          gross_cents: parseBRL(raw.gross_text),
          net_cents: net,
          pending: raw.screen === "pedido",
          notes,
        },
      };
    case "resumo_periodo": {
      const month = inRange(raw.month, 1, 12);
      const kind = raw.period_kind === "year" || (raw.period_kind === "unknown" && !month) ? "year" : "month";
      return {
        ok: true,
        draft: {
          type: "period",
          period_kind: kind,
          year: inRange(raw.year, 2000, 2100),
          month: kind === "month" ? month : null,
          net_cents: net,
          gross_cents: parseBRL(raw.gross_text),
          fees_cents: parseBRL(raw.fees_text),
          services_count: inRange(raw.services_count, 0, 100000),
          notes,
        },
      };
    }
    case "total_ate_hoje":
      return {
        ok: false,
        error: `Esse print é o total recebido desde o início${net !== null ? ` (${formatBRL(net)})` : ""}, sem separar por mês. ${HOW_TO}`,
      };
    case "lista":
      return { ok: false, error: `Esse print é uma lista e não mostra quanto você recebe. ${HOW_TO}` };
    default:
      return { ok: false, error: `Esse print não parece ser de uma reserva do Petlove. ${HOW_TO}` };
  }
}

const HOW_TO = "Para o mês a mês, envie o print dos Detalhes de cada reserva (Reservas → toque na reserva → Detalhes).";

export async function readPetlovePrint(
  bytes: Buffer,
  mediaType: string,
  today: string,
): Promise<{ ok: true; draft: PetloveDraft } | { ok: false; error: string }> {
  if (!aiEnabled()) return { ok: false, error: "Leitura automática desligada (falta ANTHROPIC_API_KEY). Digite os valores." };
  if (!IMAGE_TYPES.includes(mediaType as ImageType)) return { ok: false, error: "Envie uma imagem (JPG, PNG ou WebP)." };
  if (bytes.length > MAX_IMAGE_BYTES) return { ok: false, error: "Imagem muito grande (máx. 4 MB)." };

  const client = new Anthropic();
  let response: Anthropic.Beta.BetaMessage;
  try {
    response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default", // se o modelo recusar, a API tenta outro modelo na mesma chamada
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType as ImageType, data: bytes.toString("base64") } },
            { type: "text", text: PROMPT },
          ],
        },
      ],
    });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) return { ok: false, error: "Chave da Anthropic inválida." };
    if (error instanceof Anthropic.RateLimitError) return { ok: false, error: "Muitas leituras seguidas. Tente de novo em instantes." };
    if (error instanceof Anthropic.APIError) return { ok: false, error: `Não foi possível ler o print (erro ${error.status ?? "de rede"}).` };
    throw error;
  }

  if (response.stop_reason !== "end_turn") {
    return { ok: false, error: "Não foi possível ler este print. Digite os valores." };
  }
  const block = response.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text");
  let raw: Raw;
  try {
    raw = JSON.parse(block?.text ?? "");
  } catch {
    return { ok: false, error: "Não foi possível ler este print. Digite os valores." };
  }
  return toDraft(raw, today);
}
