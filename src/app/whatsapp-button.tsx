"use client";

// Abre o WhatsApp Web no computador e o app do WhatsApp no celular,
// já na conversa do cliente e com a mensagem pronta.
export function WhatsAppButton({ phone, message }: { phone: string | null; message: string }) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 10) {
    return (
      <span className="button disabled" title="Cadastre o WhatsApp do cliente em Dados do cliente">
        WhatsApp sem número
      </span>
    );
  }
  const number = digits.startsWith("55") && digits.length >= 12 ? digits : `55${digits}`;
  const text = encodeURIComponent(message);
  const web = `https://web.whatsapp.com/send?phone=${number}&text=${text}`;
  const mobile = `https://wa.me/${number}?text=${text}`;
  return (
    <a
      className="button"
      href={web}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => {
        if (/android|iphone|ipad|ipod/i.test(navigator.userAgent)) {
          e.preventDefault();
          window.open(mobile, "_blank");
        }
      }}
    >
      Enviar no WhatsApp
    </a>
  );
}
