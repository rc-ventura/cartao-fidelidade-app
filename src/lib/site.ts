import { headers } from "next/headers";

// Endereço do link que vai para o cliente. Precisa ser o site PÚBLICO: as prévias da Vercel (…-git-…vercel.app)
// pedem login da Vercel, então preferimos o domínio de produção, mesmo quando o painel é aberto numa prévia.
export async function siteOrigin() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}
