// Normaliza o número digitado e monta os links do WhatsApp.
// Sem imports: também é testado direto pelo Node (tests/unit).

/** Só dígitos, com o 55 do Brasil. Devolve null se não parecer um telefone com DDD. */
export function normalizePhone(input: string | null | undefined): string | null {
  const digits = (input ?? "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  if (digits.startsWith("55") && digits.length >= 12) return digits;
  return `55${digits}`;
}

export function whatsappUrls(phone: string | null | undefined, message: string) {
  const number = normalizePhone(phone);
  if (!number) return null;
  const text = encodeURIComponent(message);
  return {
    web: `https://web.whatsapp.com/send?phone=${number}&text=${text}`,
    mobile: `https://wa.me/${number}?text=${text}`,
  };
}
