import { createHmac } from "node:crypto";
import { test, expect, type Browser, type Page } from "@playwright/test";
import { createClient, deleteClient, expectStay, publicLink, setSettings, uniqueName } from "./helpers";

// Precisa do Mercado Pago de mentira (tests/support/mock-mercadopago.cjs). Contra o site de verdade, não roda.
const MOCK = "http://localhost:4998";
const SECRET = process.env.E2E_MP_WEBHOOK_SECRET;
test.skip(!SECRET, "só com o Mercado Pago de mentira (E2E_MP_WEBHOOK_SECRET)");

async function comCobranca(page: Page, browser: Browser, nome: string) {
  await setSettings(page, { rate: "80" });
  const url = await createClient(page, { name: uniqueName(nome), pets: "Thor" });
  await page.getByLabel("Entrada").fill("2032-05-01");
  await page.getByLabel("Saída").fill("2032-05-04"); // 3 x 80 = 240
  await expect(page.getByLabel(/Cobrar pelo app/)).toBeChecked();
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await expectStay(page, "2032-05-01", "2032-05-04");
  await expect(page.getByText("aguardando pagamento")).toBeVisible();
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const cli = await ctx.newPage();
  const link = await publicLink(page);
  await cli.goto(link);
  return { url, cli, ctx, link };
}

/** Paga na página de mentira e devolve o número do pagamento. */
async function pagar(cli: Page, botao: string, status: string) {
  await cli.getByRole("button", { name: botao }).click();
  await cli.waitForURL(/4998\/checkout/);
  const volta = cli.waitForRequest(/\/retorno\?payment_id=/);
  await cli.getByRole("link", { name: status }).click();
  const id = new URL((await volta).url()).searchParams.get("payment_id")!;
  await cli.waitForURL(/\/c\/[0-9a-f]{32}\?pagamento=/);
  return id;
}

function avisar(page: Page, id: string, secret = SECRET!) {
  const ts = String(Math.floor(Date.now() / 1000));
  const v1 = createHmac("sha256", secret).update(`id:${id};request-id:r1;ts:${ts};`).digest("hex");
  return page.request.post(`/api/mercadopago?type=payment&data.id=${id}`, { headers: { "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": "r1" } });
}

test.describe("Pagamento pelo Mercado Pago", () => {
  test.afterEach(async ({ page }) => setSettings(page, { rate: "" }));

  test("pagar tudo de uma vez", async ({ page, browser }) => {
    const { url, cli, ctx } = await comCobranca(page, browser, "pagar tudo");
    await expect(cli.getByRole("button", { name: "Pagar 50% agora: R$ 120,00" })).toBeVisible();
    await pagar(cli, "Pagar tudo: R$ 240,00", "approved");
    await expect(cli.getByText("Pagamento confirmado")).toBeVisible();
    await expect(cli.getByText("pago ✓")).toBeVisible();
    await expect(cli.getByTestId("cobranca")).toHaveCount(0);
    await page.goto(url);
    await expect(page.getByText("pago ✓")).toBeVisible();
    await ctx.close();
    await deleteClient(page, url);
  });

  test("50% agora e 50% depois", async ({ page, browser }) => {
    const { url, cli, ctx } = await comCobranca(page, browser, "metade");
    await pagar(cli, "Pagar 50% agora", "approved");
    await expect(cli.getByText("Já pago: R$ 120,00 de R$ 240,00")).toBeVisible();
    await page.goto(url);
    await expect(page.getByText("recebido R$ 120,00")).toBeVisible();
    await expect(page.getByText("aguardando pagamento")).toBeVisible();
    await pagar(cli, "Pagar o restante: R$ 120,00", "approved");
    await expect(cli.getByText("pago ✓")).toBeVisible();
    await ctx.close();
    await deleteClient(page, url);
  });

  test("recusado e em análise não quitam (mesmo com status=approved na URL); o aviso confirma depois; estorno desfaz", async ({ page, browser }) => {
    const { url, cli, ctx, link } = await comCobranca(page, browser, "análise");
    await pagar(cli, "Pagar tudo", "rejected");
    await expect(cli.getByText("não foi concluído")).toBeVisible();
    const id = await pagar(cli, "Pagar tudo", "in_process");
    await expect(cli.getByText("em análise")).toBeVisible();
    await expect(cli.getByTestId("cobranca")).toBeVisible();

    // aviso legítimo, mas lá ainda está em análise
    expect((await avisar(page, id)).status()).toBe(200);
    await cli.goto(link);
    await expect(cli.getByTestId("cobranca")).toBeVisible();

    await page.request.post(`${MOCK}/set?id=${id}`, { data: { status: "approved" } });
    expect((await avisar(page, id, "chave-errada")).status(), "aviso falso é recusado").toBe(401);
    await cli.goto(link);
    await expect(cli.getByTestId("cobranca")).toBeVisible();
    expect((await avisar(page, id)).status()).toBe(200);
    await cli.goto(link);
    await expect(cli.getByText("pago ✓")).toBeVisible();

    await page.request.post(`${MOCK}/set?id=${id}`, { data: { status: "refunded", transaction_amount_refunded: 240 } });
    expect((await avisar(page, id)).status()).toBe(200);
    await cli.goto(link);
    await expect(cli.getByText("pago ✓")).toHaveCount(0);
    await expect(cli.getByTestId("cobranca")).toHaveCount(0);
    expect((await avisar(page, "123456")).status(), "pagamento desconhecido é ignorado").toBe(200);
    await ctx.close();
    await deleteClient(page, url);
  });

  test("cuidador: marcar como pago, desfazer e cobrar de novo", async ({ page, browser }) => {
    const { url, cli, ctx, link } = await comCobranca(page, browser, "manual");
    await page.getByText("R$ 240,00 ✎").click();
    await page.getByRole("button", { name: "marcar como pago" }).click();
    await expect(page.getByText("pago ✓")).toBeVisible();
    await cli.goto(link);
    await expect(cli.getByTestId("cobranca")).toHaveCount(0);
    await page.getByRole("button", { name: "desfazer pago" }).click();
    await expect(page.getByText("pago ✓")).toHaveCount(0);
    await page.getByRole("button", { name: "cobrar pelo app" }).click();
    await expect(page.getByText("aguardando pagamento")).toBeVisible();
    await cli.goto(link);
    await expect(cli.getByTestId("cobranca")).toBeVisible();
    await ctx.close();
    await deleteClient(page, url);
  });
});
