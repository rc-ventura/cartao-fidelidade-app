import "server-only";
import { createClient } from "@supabase/supabase-js";
import { MercadoPagoConfig, Payment, Preference } from "mercadopago";
import { paymentResult, toCents, type PaymentResult } from "./payments";
import { SUPABASE_URL } from "./supabase";

/** Ligado só com as duas chaves: a do Mercado Pago e a secreta do Supabase (para gravar o pagamento). */
export const paymentsEnabled = () =>
  Boolean(process.env.MERCADO_PAGO_ACCESS_TOKEN && process.env.SUPABASE_SECRET_KEY);

const config = () =>
  new MercadoPagoConfig({ accessToken: process.env.MERCADO_PAGO_ACCESS_TOKEN!, options: { timeout: 8000 } });

/** Cria a cobrança e devolve a página de pagamento do Mercado Pago (Pix ou cartão, à vista). */
export async function createCheckout(p: { stayId: string; title: string; cents: number; origin: string; token: string }) {
  const back = `${p.origin}/c/${p.token}/retorno`;
  const https = p.origin.startsWith("https://"); // o Mercado Pago recusa endereços locais nestes campos
  const pref = await new Preference(config()).create({
    body: {
      items: [{ id: p.stayId, title: p.title, quantity: 1, currency_id: "BRL", unit_price: p.cents / 100 }],
      external_reference: p.stayId,
      back_urls: { success: back, pending: back, failure: back },
      // sem boleto nem lotérica; cartão em 1x
      payment_methods: { excluded_payment_types: [{ id: "ticket" }, { id: "atm" }], installments: 1 },
      ...(https && { auto_return: "approved", notification_url: `${p.origin}/api/mercadopago?source_news=webhooks` }),
    },
  });
  if (!pref.init_point) throw new Error("Mercado Pago não devolveu a página de pagamento");
  return pref.init_point;
}

/**
 * Pergunta ao Mercado Pago como está o pagamento e grava no banco. É a ÚNICA forma de uma hospedagem ficar paga
 * pelo app: o aviso (webhook) e a volta do navegador só dizem QUAL pagamento conferir, nunca o resultado.
 */
export async function syncPayment(paymentId: string): Promise<PaymentResult | null> {
  if (!/^\d{1,20}$/.test(paymentId)) return null;
  let pay;
  try {
    pay = await new Payment(config()).get({ id: paymentId });
  } catch (e) {
    if ((e as { status?: number }).status === 404) return null; // pagamento de teste ou de outra conta
    throw e;
  }
  const stayId = pay.external_reference ?? "";
  if (!pay.status || pay.currency_id !== "BRL" || !/^[0-9a-f-]{36}$/.test(stayId)) return null;

  const admin = createClient(SUPABASE_URL, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await admin.rpc("record_payment", {
    p_payment_id: paymentId,
    p_stay_id: stayId,
    p_status: pay.status,
    p_method: pay.payment_type_id ?? null,
    p_amount_cents: toCents(pay.transaction_amount),
    p_refunded_cents: toCents(pay.transaction_amount_refunded),
  });
  if (error) throw new Error(`record_payment: ${error.message}`);
  return paymentResult(pay.status);
}
