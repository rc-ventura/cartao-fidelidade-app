"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { parseBRL } from "@/lib/pricing";
import { createCheckout, paymentsEnabled } from "@/lib/mercado-pago";
import { payOptions } from "@/lib/payments";
import { siteOrigin } from "@/lib/site";
import { formatDate, type Card } from "@/lib/types";
import { normalizeCode, readPetlovePrint, type PeriodDraft } from "@/lib/petlove-ai";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const opt = (f: FormData, k: string) => str(f, k) || null;

function fail(path: string, message: string): never {
  redirect(`${path}?erro=${encodeURIComponent(message)}`);
}

export async function login(form: FormData) {
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithPassword({
    email: str(form, "email"),
    password: str(form, "password"),
  });
  if (error) fail("/login", "E-mail ou senha inválidos.");
  redirect("/");
}

export async function logout() {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function createClient(form: FormData) {
  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("clients")
    .insert({ name: str(form, "name"), phone: opt(form, "phone"), notes: opt(form, "notes") })
    .select("id")
    .single();
  if (error || !data) fail("/clientes/novo", "Não foi possível salvar o cliente.");

  const pets = str(form, "pets").split(",").map((p) => p.trim()).filter(Boolean);
  if (pets.length) {
    await supabase.from("pets").insert(pets.map((name) => ({ client_id: data.id, name })));
  }
  revalidatePath("/");
  redirect(`/clientes/${data.id}`);
}

export async function updateClient(form: FormData) {
  const id = str(form, "client_id");
  const supabase = await supabaseServer();
  const { error } = await supabase
    .from("clients")
    .update({ name: str(form, "name"), phone: opt(form, "phone"), notes: opt(form, "notes") })
    .eq("id", id);
  if (error) fail(`/clientes/${id}`, "Não foi possível salvar o cliente.");
  revalidatePath(`/clientes/${id}`);
}

export async function deleteClient(form: FormData) {
  const supabase = await supabaseServer();
  await supabase.from("clients").delete().eq("id", str(form, "client_id"));
  revalidatePath("/");
  redirect("/");
}

export async function addPet(form: FormData) {
  const id = str(form, "client_id");
  const supabase = await supabaseServer();
  await supabase.from("pets").insert({ client_id: id, name: str(form, "name"), species: opt(form, "species") });
  revalidatePath(`/clientes/${id}`);
}

export async function deletePet(form: FormData) {
  const supabase = await supabaseServer();
  await supabase.from("pets").delete().eq("id", str(form, "pet_id"));
  revalidatePath(`/clientes/${str(form, "client_id")}`);
}

export async function addStay(form: FormData) {
  const id = str(form, "client_id");
  const checkIn = str(form, "check_in");
  const checkOut = str(form, "check_out");
  if (!checkIn || !checkOut || checkOut <= checkIn) {
    fail(`/clientes/${id}`, "A saída precisa ser depois da entrada.");
  }
  // Valor cobrado: o que a calculadora preencheu (ou o cuidador corrigiu). Vazio = calcular aqui.
  const typed = str(form, "amount");
  const amount = parseBRL(typed);
  if (typed && amount === null) fail(`/clientes/${id}`, "Valor inválido. Use, por exemplo, 150,00.");

  const supabase = await supabaseServer();
  const { data: stay, error } = await supabase
    .from("stays")
    .insert({
      client_id: id,
      check_in: checkIn,
      check_out: checkOut,
      pets_count: Math.max(1, Number(str(form, "pets_count")) || 1),
      notes: opt(form, "notes"),
      amount_cents: amount,
    })
    .select("id")
    .single();
  if (error || !stay) {
    const msg =
      error?.code === "23P01"
        ? "Já existe uma hospedagem desse cliente nesse período."
        : error?.code === "23514"
          ? "Confira as datas (máx. 90 noites), o número de pets (1 a 10) e o valor."
          : "Não foi possível registrar a hospedagem.";
    fail(`/clientes/${id}`, msg);
  }
  if (amount === null) await fillAmount(supabase, id, stay.id);
  if (form.get("charge") && paymentsEnabled()) {
    // sem valor (ou grátis) não há o que cobrar: fica sem cobrança
    await supabase.from("stays").update({ payment_status: "open" }).eq("id", stay.id).gt("amount_cents", 0);
  }
  revalidatePath(`/clientes/${id}`);
  revalidatePath("/financeiro");
}

/** Sem valor digitado (ex.: JavaScript desligado): diárias a cobrar x valor da diária das Ajustes. */
async function fillAmount(supabase: Awaited<ReturnType<typeof supabaseServer>>, clientId: string, stayId: string) {
  const [{ data: settings }, { data: summary }] = await Promise.all([
    supabase.from("settings").select("daily_rate_cents").maybeSingle(),
    supabase.rpc("my_loyalty_summary", { p_client_id: clientId }),
  ]);
  const rate = settings?.daily_rate_cents ?? 0;
  const st = (summary?.stays as { id: string; paid: number }[] | undefined)?.find((s) => s.id === stayId);
  if (rate > 0 && st) await supabase.from("stays").update({ amount_cents: st.paid * rate }).eq("id", stayId);
}

export async function updateStayAmount(form: FormData) {
  const id = str(form, "client_id");
  const typed = str(form, "amount");
  const amount = parseBRL(typed);
  if (typed && amount === null) fail(`/clientes/${id}`, "Valor inválido. Use, por exemplo, 150,00.");
  const supabase = await supabaseServer();
  if (!amount && paymentsEnabled()) {
    // tirar o valor encerra a cobrança em aberto
    await supabase.from("stays").update({ payment_status: "none" }).eq("id", str(form, "stay_id")).eq("payment_status", "open");
  }
  const { error } = await supabase.from("stays").update({ amount_cents: amount }).eq("id", str(form, "stay_id"));
  if (error) fail(`/clientes/${id}`, "Não foi possível salvar o valor.");
  revalidatePath(`/clientes/${id}`);
  revalidatePath("/financeiro");
}

/** Cuidador: cobrar pelo app, marcar como paga (dinheiro, Pix direto) ou voltar atrás. */
export async function setStayPayment(form: FormData) {
  const id = str(form, "client_id");
  const to = str(form, "to");
  if (to !== "none" && to !== "open" && to !== "paid") return;
  const supabase = await supabaseServer();
  const { error } = await supabase
    .from("stays")
    .update({ payment_status: to, paid_at: to === "paid" ? new Date().toISOString() : null, paid_via: to === "paid" ? "manual" : null })
    .eq("id", str(form, "stay_id"));
  if (error) fail(`/clientes/${id}`, error.code === "23514" ? "Preencha o valor antes de cobrar." : "Não foi possível mudar o pagamento.");
  revalidatePath(`/clientes/${id}`);
}

/** Cliente (sem login): abre a página do Mercado Pago. O valor vem sempre do banco, nunca do navegador. */
export async function payStay(form: FormData) {
  const token = str(form, "token");
  if (!/^[0-9a-f]{32}$/.test(token) || !paymentsEnabled()) return;
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("public_card", { p_token: token });
  const stay = (data as Card | null)?.stays.find((s) => s.id === str(form, "stay_id"));
  const option = payOptions(stay?.charge_cents ?? 0, stay?.received_cents ?? 0).find((o) => o.part === str(form, "part"));
  if (!stay || !option) redirect(`/c/${token}`); // já paga ou mudou: mostra o cartão atualizado

  let url: string;
  try {
    url = await createCheckout({
      stayId: stay.id,
      title: `Hospedagem ${formatDate(stay.check_in)} a ${formatDate(stay.check_out)}${option.part === "half" ? " (50%)" : option.part === "rest" ? " (restante)" : ""}`,
      cents: option.cents,
      origin: await siteOrigin(),
      token,
    });
  } catch (e) {
    console.error("Mercado Pago: não abriu a cobrança", e instanceof Error ? e.message : "");
    redirect(`/c/${token}?pagamento=indisponivel`);
  }
  redirect(url);
}

export async function deleteStay(form: FormData) {
  const supabase = await supabaseServer();
  await supabase.from("stays").delete().eq("id", str(form, "stay_id"));
  revalidatePath(`/clientes/${str(form, "client_id")}`);
  revalidatePath("/financeiro");
}

export async function saveSettings(form: FormData) {
  const supabase = await supabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  const { error } = await supabase.from("settings").upsert({
    owner_id: claims?.claims.sub,
    nights_per_reward: Math.max(1, Number(str(form, "nights_per_reward")) || 7),
    count_mode: str(form, "count_mode") === "stay" ? "stay" : "pet",
    business_name: str(form, "business_name") || "Hospedagem Pet",
    daily_rate_cents: parseBRL(str(form, "daily_rate")) ?? 0,
    updated_at: new Date().toISOString(),
  });
  if (error) fail("/configuracoes", "Não foi possível salvar.");
  revalidatePath("/", "layout");
  redirect("/configuracoes?ok=1");
}

// ===== Petlove =====

/** Lê um print (imagem) e devolve um rascunho para o cuidador conferir. Não grava nada. */
export async function readPetlove(form: FormData) {
  const supabase = await supabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return { ok: false as const, error: "Entre de novo no app." };
  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) return { ok: false as const, error: "Escolha uma imagem." };
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  return readPetlovePrint(Buffer.from(await file.arrayBuffer()), file.type, today);
}

export type PetloveInput = Omit<PeriodDraft, "notes" | "type"> & { notes?: string };

/** Grava (ou substitui) o resumo do Petlove de um mês ou do ano. */
export async function savePetloveReport(input: PetloveInput) {
  const kind = input.period_kind === "year" ? "year" : "month";
  const year = Number(input.year);
  const month = kind === "year" ? 0 : Number(input.month);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return { ok: false as const, error: "Informe o ano." };
  if (kind === "month" && !(Number.isInteger(month) && month >= 1 && month <= 12))
    return { ok: false as const, error: "Informe o mês." };
  if (input.net_cents === null || !Number.isInteger(input.net_cents) || input.net_cents < 0)
    return { ok: false as const, error: "Informe quanto você recebeu." };
  const cents = (v: number | null) => (v === null || !Number.isInteger(v) || v < 0 ? null : v);
  const row = {
    period_kind: kind,
    year,
    month,
    net_cents: input.net_cents,
    gross_cents: cents(input.gross_cents),
    fees_cents: cents(input.fees_cents),
    services_count: cents(input.services_count),
    notes: input.notes?.trim() ? input.notes.trim().slice(0, 300) : null,
    updated_at: new Date().toISOString(),
  };

  const supabase = await supabaseServer();
  const { data: existing } = await supabase
    .from("petlove_reports")
    .select("id")
    .eq("period_kind", kind)
    .eq("year", year)
    .eq("month", month);
  const { error } = existing?.length
    ? await supabase.from("petlove_reports").update(row).eq("id", existing[0].id)
    : await supabase.from("petlove_reports").insert(row);
  if (error) return { ok: false as const, error: "Não foi possível salvar. Confira os valores." };
  revalidatePath("/financeiro");
  return { ok: true as const, replaced: Boolean(existing?.length) };
}

export async function deletePetloveReport(form: FormData) {
  const supabase = await supabaseServer();
  await supabase.from("petlove_reports").delete().eq("id", str(form, "report_id"));
  revalidatePath("/financeiro");
}

export type BookingInput = {
  code: string;
  check_in: string;
  nights: number | null;
  pets_count: number | null;
  gross_cents: number | null;
  net_cents: number | null;
  notes?: string;
};

/** Grava uma reserva do Petlove. O código identifica: a mesma reserva importada de novo substitui, não soma. */
export async function savePetloveBooking(input: BookingInput) {
  const code = normalizeCode(input.code);
  if (!code) return { ok: false as const, error: "Informe o código da reserva (evita contar duas vezes)." };
  const date = String(input.check_in ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))
    return { ok: false as const, error: "Informe a data de entrada." };
  const int = (v: number | null, min: number, max: number) => (v !== null && Number.isInteger(v) && v >= min && v <= max ? v : null);
  const net = int(input.net_cents, 0, 100000000);
  if (net === null) return { ok: false as const, error: "Informe o total a receber." };
  const row = {
    code,
    check_in: date,
    nights: int(input.nights, 0, 365),
    pets_count: int(input.pets_count, 1, 20),
    gross_cents: int(input.gross_cents, 0, 100000000),
    net_cents: net,
    notes: input.notes?.trim() ? input.notes.trim().slice(0, 300) : null,
    updated_at: new Date().toISOString(),
  };

  const supabase = await supabaseServer();
  const { data: existing } = await supabase.from("petlove_bookings").select("id").eq("code", code);
  const { error } = existing?.length
    ? await supabase.from("petlove_bookings").update(row).eq("id", existing[0].id)
    : await supabase.from("petlove_bookings").insert(row);
  if (error) return { ok: false as const, error: "Não foi possível salvar. Confira os valores." };
  revalidatePath("/financeiro");
  return { ok: true as const, replaced: Boolean(existing?.length) };
}

export async function deletePetloveBooking(form: FormData) {
  const supabase = await supabaseServer();
  await supabase.from("petlove_bookings").delete().eq("id", str(form, "booking_id"));
  revalidatePath("/financeiro");
}
