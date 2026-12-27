import { WebhookSignatureValidator } from "mercadopago";
import type { NextRequest } from "next/server";
import { paymentsEnabled, syncPayment } from "@/lib/mercado-pago";

// Aviso do Mercado Pago ("algo mudou no pagamento X"). O conteúdo não é confiável: serve só para saber
// qual pagamento conferir lá (syncPayment). Erro 500 faz o Mercado Pago tentar de novo mais tarde.
export async function POST(request: NextRequest) {
  if (!paymentsEnabled()) return new Response(null, { status: 404 });
  const q = request.nextUrl.searchParams;
  const id = q.get("data.id");

  const secret = process.env.MERCADO_PAGO_WEBHOOK_SECRET;
  if (secret) {
    try {
      WebhookSignatureValidator.validate({
        xSignature: request.headers.get("x-signature"),
        xRequestId: request.headers.get("x-request-id"),
        dataId: id,
        secret,
      });
    } catch {
      return new Response(null, { status: 401 });
    }
  }
  if (q.get("type") !== "payment" || !id) return new Response(null, { status: 200 });

  try {
    await syncPayment(id);
  } catch (e) {
    console.error("Mercado Pago: não deu para conferir o pagamento", id, e instanceof Error ? e.message : "");
    return new Response(null, { status: 500 });
  }
  return new Response(null, { status: 200 });
}
