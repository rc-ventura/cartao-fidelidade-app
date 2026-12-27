import { expect, type Page } from "@playwright/test";

export const SETTINGS_FILE = "tests/e2e/.auth/settings.json";
export const AUTH_FILE = "tests/e2e/.auth/state.json";

export type Settings = { business_name: string; nights: string; mode: "pet" | "stay"; rate?: string };

export function uniqueName(label: string) {
  return `E2E ${label} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

export async function setSettings(page: Page, s: Partial<Settings>) {
  await page.goto("/configuracoes");
  if (s.business_name !== undefined) await page.getByLabel("Nome que aparece no cartão").fill(s.business_name);
  if (s.nights !== undefined) await page.getByLabel(/Diárias pagas até a próxima/).fill(s.nights);
  if (s.rate !== undefined) await page.getByLabel(/Valor da diária/).fill(s.rate);
  if (s.mode === "pet") await page.getByRole("radio", { name: /Por pet/ }).check();
  if (s.mode === "stay") await page.getByRole("radio", { name: /Por estadia/ }).check();
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Salvo ✓")).toBeVisible();
}

export async function readSettings(page: Page): Promise<Settings> {
  await page.goto("/configuracoes");
  return {
    business_name: await page.getByLabel("Nome que aparece no cartão").inputValue(),
    nights: await page.getByLabel(/Diárias pagas até a próxima/).inputValue(),
    mode: (await page.getByRole("radio", { name: /Por estadia/ }).isChecked()) ? "stay" : "pet",
    rate: await page.getByLabel(/Valor da diária/).inputValue(),
  };
}

/** Configuração padrão dos testes: 7 diárias, por pet. */
export const DEFAULTS: Settings = { business_name: "Hospedagem Pet", nights: "7", mode: "pet" };

export async function createClient(
  page: Page,
  c: { name: string; phone?: string; pets?: string; notes?: string },
) {
  await page.goto("/clientes/novo");
  await page.getByLabel("Nome do tutor").fill(c.name);
  if (c.phone) await page.getByLabel(/WhatsApp/).fill(c.phone);
  if (c.pets) await page.getByLabel(/Pets \(separados/).fill(c.pets);
  if (c.notes) await page.getByLabel("Observações").fill(c.notes);
  await page.getByRole("button", { name: "Salvar" }).click();
  await page.waitForURL(/\/clientes\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: c.name })).toBeVisible();
  return page.url();
}

export async function addStay(
  page: Page,
  s: { from: string; to: string; pets?: number },
) {
  await page.getByLabel("Entrada").fill(s.from);
  await page.getByLabel("Saída").fill(s.to);
  if (s.pets !== undefined) await page.getByLabel("Pets", { exact: true }).fill(String(s.pets));
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
}

/** "2026-10-01" -> "01/10/2026" */
export const br = (iso: string) => iso.split("-").reverse().join("/");

export async function expectStay(page: Page, from: string, to: string) {
  await expect(page.getByText(`${br(from)} → ${br(to)}`)).toBeVisible();
}

/** Cartão de fidelidade no topo da página do cliente (painel): destaque, barra e total. */
export function summary(page: Page) {
  return page.locator("section.card").first();
}

/** Presente aceso: n diárias grátis de saldo para a próxima hospedagem. */
export async function giftReady(page: Page, n = 1) {
  const name = `${n} ${n === 1 ? "diária grátis" : "diárias grátis"} na próxima hospedagem`;
  await expect(page.getByRole("img", { name }).first()).toBeVisible();
}

/** Presente apagado: faltam N diárias. */
export async function giftMissing(page: Page, n: number) {
  const name = `Faltam ${n} ${n === 1 ? "diária" : "diárias"} para a grátis`;
  await expect(page.getByRole("img", { name })).toBeVisible();
}

/** Anel "N de 7 diárias" rumo à próxima grátis. */
export async function progress(page: Page, filled: number, total = 7) {
  await expect(page.getByRole("progressbar", { name: `${filled} de ${total} diárias` })).toBeVisible();
}

export async function publicLink(page: Page) {
  return (await page.getByRole("link", { name: "Ver cartão" }).getAttribute("href"))!;
}

export async function deleteClient(page: Page, url: string) {
  await page.goto(url);
  await page.getByText("Dados do cliente").click();
  await page.getByLabel("Confirmo").check();
  await page.getByRole("button", { name: /Excluir cliente/ }).click();
  await page.waitForURL(/\/$/);
}
