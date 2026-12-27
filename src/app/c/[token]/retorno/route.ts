import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { paymentsEnabled, syncPayment } from "@/lib/mercado-pago";
import type { PaymentResult } from "@/lib/payments";

// Volta do Mercado Pago: confere o pagamento lá na hora (sem esperar o aviso) e mostra o cartão atualizado.
export async function GET(request: NextRequest, { params }: RouteContext<"/c/[token]/retorno">) {
  const { token } = await params;
  const id = request.nextUrl.searchParams.get("payment_id");
  let result: PaymentResult | null = null;
  if (id && paymentsEnabled()) {
    try {
      result = await syncPayment(id);
    } catch (e) {
      console.error("Mercado Pago: retorno sem conferência", id, e instanceof Error ? e.message : "");
      result = "pendente"; // o aviso (webhook) ainda confirma
    }
  }
  redirect(`/c/${encodeURIComponent(token)}${result ? `?pagamento=${result}` : ""}`);
}
