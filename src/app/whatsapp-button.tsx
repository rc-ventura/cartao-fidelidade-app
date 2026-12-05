"use client";

import { whatsappUrls } from "@/lib/whatsapp";

// Abre o WhatsApp Web no computador e o app do WhatsApp no celular,
// já na conversa do cliente e com a mensagem pronta.
export function WhatsAppButton({ phone, message }: { phone: string | null; message: string }) {
  const urls = whatsappUrls(phone, message);
  if (!urls) {
    return (
      <span className="button disabled" title="Cadastre o WhatsApp do cliente em Dados do cliente">
        WhatsApp sem número
      </span>
    );
  }
  return (
    <a
      className="button"
      href={urls.web}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => {
        if (/android|iphone|ipad|ipod/i.test(navigator.userAgent)) {
          e.preventDefault();
          window.open(urls.mobile, "_blank");
        }
      }}
    >
      Enviar no WhatsApp
    </a>
  );
}
