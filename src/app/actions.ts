"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";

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
  const supabase = await supabaseServer();
  const { error } = await supabase.from("stays").insert({
    client_id: id,
    check_in: checkIn,
    check_out: checkOut,
    pets_count: Math.max(1, Number(str(form, "pets_count")) || 1),
    notes: opt(form, "notes"),
  });
  if (error) fail(`/clientes/${id}`, "Não foi possível registrar a hospedagem.");
  revalidatePath(`/clientes/${id}`);
}

export async function deleteStay(form: FormData) {
  const supabase = await supabaseServer();
  await supabase.from("stays").delete().eq("id", str(form, "stay_id"));
  revalidatePath(`/clientes/${str(form, "client_id")}`);
}

export async function redeem(form: FormData) {
  const id = str(form, "client_id");
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("my_loyalty_summary", { p_client_id: id });
  if (!data || data.available < 1) fail(`/clientes/${id}`, "Este cliente não tem diária grátis disponível.");
  await supabase.from("redemptions").insert({ client_id: id, notes: opt(form, "notes") });
  revalidatePath(`/clientes/${id}`);
}

export async function deleteRedemption(form: FormData) {
  const supabase = await supabaseServer();
  await supabase.from("redemptions").delete().eq("id", str(form, "redemption_id"));
  revalidatePath(`/clientes/${str(form, "client_id")}`);
}

export async function saveSettings(form: FormData) {
  const supabase = await supabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  const { error } = await supabase.from("settings").upsert({
    owner_id: claims?.claims.sub,
    nights_per_reward: Math.max(1, Number(str(form, "nights_per_reward")) || 7),
    count_mode: str(form, "count_mode") === "pet" ? "pet" : "stay",
    business_name: str(form, "business_name") || "Hospedagem Pet",
    updated_at: new Date().toISOString(),
  });
  if (error) fail("/configuracoes", "Não foi possível salvar.");
  revalidatePath("/", "layout");
  redirect("/configuracoes?ok=1");
}
