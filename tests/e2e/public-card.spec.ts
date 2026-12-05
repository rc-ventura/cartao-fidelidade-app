import { test, expect, type Browser } from "@playwright/test";
import {
  addStay, createClient, deleteClient, expectStay, giftMissing, giftReady, publicLink, setSettings, uniqueName, DEFAULTS,
} from "./helpers";

// O cliente abre o link sem login: contexto novo e SEM a sessão do cuidador.
// (O Playwright aplica o storageState do projeto a todo contexto novo, então zeramos aqui.)
async function comoCliente(browser: Browser, link: string) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    storageState: { cookies: [], origins: [] },
  });
  const page = await ctx.newPage();
  const resp = await page.goto(link);
  return { ctx, page, resp };
}

test.describe("Cartão do cliente (link público)", () => {
  test.afterEach(async ({ page }) => {
    await setSettings(page, DEFAULTS);
  });

  test("mostra nome, pets, carimbos e quanto falta, sem pedir login", async ({ page, browser }) => {
    const nome = uniqueName("pub");
    const url = await createClient(page, { name: nome, phone: "11 98765-4321", pets: "Thor, Mel", notes: "alergia-secreta" });
    await addStay(page, { from: "2026-10-01", to: "2026-10-04", pets: 2 });
    await expectStay(page, "2026-10-01", "2026-10-04");
    const link = await publicLink(page);

    const { ctx, page: cli, resp } = await comoCliente(browser, link);
    expect(resp?.status()).toBe(200);
    expect(await ctx.cookies(), "o cliente não pode ter cookie de login").toHaveLength(0);
    await expect(cli).toHaveURL(link);
    await expect(cli.getByRole("heading", { name: /Olá, E2E/ })).toBeVisible();
    await expect(cli.getByText("Thor · Mel")).toBeVisible();
    await expect(cli.getByRole("progressbar", { name: "6 de 7 diárias" })).toBeVisible();
    await giftMissing(cli, 1);
    await expect(cli.getByText("01/10/2026 → 04/10/2026")).toBeVisible();
    await expect(cli.getByText("6 diárias")).toBeVisible();
    await ctx.close();
    await deleteClient(page, url);
  });

  test("não vaza telefone, observações nem dados do painel", async ({ page, browser }) => {
    const url = await createClient(page, { name: uniqueName("vaza"), phone: "11 98765-4321", pets: "Thor", notes: "alergia-secreta" });
    const link = await publicLink(page);

    const { ctx, page: cli } = await comoCliente(browser, link);
    const html = await cli.content();
    for (const segredo of ["98765", "alergia-secreta", "owner_id", "Excluir cliente", "Registrar hospedagem"]) {
      expect(html, `a página pública não pode conter "${segredo}"`).not.toContain(segredo);
    }
    await expect(cli.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    // sem botões de edição para o cliente
    await expect(cli.getByRole("button")).toHaveCount(0);
    await ctx.close();
    await deleteClient(page, url);
  });

  test("o histórico marca em qual estadia e em qual noite saiu a diária grátis", async ({ page, browser }) => {
    const url = await createClient(page, { name: uniqueName("pub-hist"), pets: "Thor, Mel" });
    await addStay(page, { from: "2026-10-01", to: "2026-10-04", pets: 2 }); // 6
    await expectStay(page, "2026-10-01", "2026-10-04");
    await addStay(page, { from: "2026-11-10", to: "2026-11-12", pets: 2 }); // +4 = 10 pagas: saldo 1, contador 3
    await expectStay(page, "2026-11-10", "2026-11-12");
    await addStay(page, { from: "2026-12-01", to: "2026-12-03", pets: 2 }); // 4: usa o saldo na noite de 01/12
    await expectStay(page, "2026-12-01", "2026-12-03");
    const { ctx, page: cli } = await comoCliente(browser, await publicLink(page));
    const estadia = cli.getByRole("listitem").filter({ hasText: "01/12/2026 → 03/12/2026" });
    await expect(estadia).toContainText("4 diárias");
    await expect(estadia).toContainText("🎁 01/12");
    await expect(cli.getByRole("listitem").filter({ hasText: "10/11/2026" })).not.toContainText("🎁");
    await expect(cli.getByRole("listitem").filter({ hasText: "01/10/2026" })).not.toContainText("grátis");
    // 13 pagas no total: 1 grátis já usada em dezembro, contador em 6
    await expect(cli.getByRole("progressbar", { name: "6 de 7 diárias" })).toBeVisible();
    await ctx.close();
    await deleteClient(page, url);
  });

  test("a próxima diária grátis aparece para o cliente", async ({ page, browser }) => {
    const url = await createClient(page, { name: uniqueName("pub-gratis"), pets: "Thor" });
    await addStay(page, { from: "2026-10-01", to: "2026-10-08", pets: 1 });
    await expectStay(page, "2026-10-01", "2026-10-08");
    const { ctx, page: cli } = await comoCliente(browser, await publicLink(page));
    await giftReady(cli);
    await expect(cli.getByRole("progressbar", { name: "0 de 7 diárias" })).toBeVisible();
    await ctx.close();
    await deleteClient(page, url);
  });

  test("o mesmo link se atualiza sozinho quando uma nova hospedagem é lançada", async ({ page, browser }) => {
    const url = await createClient(page, { name: uniqueName("pub-live"), pets: "Thor" });
    const link = await publicLink(page);
    const { ctx, page: cli } = await comoCliente(browser, link);
    await giftMissing(cli, 7);

    await addStay(page, { from: "2026-10-01", to: "2026-10-04", pets: 1 });
    await expectStay(page, "2026-10-01", "2026-10-04");
    await cli.reload();
    await giftMissing(cli, 4);
    await ctx.close();
    await deleteClient(page, url);
  });

  test("nome do negócio de Ajustes aparece no cartão", async ({ page, browser }) => {
    await setSettings(page, { business_name: "Pet da Ana E2E" });
    const url = await createClient(page, { name: uniqueName("pub-nome"), pets: "Thor" });
    const { ctx, page: cli } = await comoCliente(browser, await publicLink(page));
    await expect(cli.getByText("Pet da Ana E2E")).toBeVisible();
    await ctx.close();
    await deleteClient(page, url);
  });

  test("cliente apagado: o link deixa de funcionar", async ({ page, browser }) => {
    const url = await createClient(page, { name: uniqueName("pub-del"), pets: "Thor" });
    const link = await publicLink(page);
    await deleteClient(page, url);
    const { ctx, resp } = await comoCliente(browser, link);
    expect(resp?.status()).toBe(404);
    await ctx.close();
  });

  test("tokens inválidos dão 404 (errado, curto, com SQL, maiúsculas)", async ({ browser }) => {
    for (const token of [
      "00000000000000000000000000000000",
      "abc",
      "' or '1'='1",
      "ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ",
      "A".repeat(32),
    ]) {
      const { ctx, resp } = await comoCliente(browser, `/c/${encodeURIComponent(token)}`);
      expect(resp?.status(), token).toBe(404);
      await ctx.close();
    }
  });

  test("link público não dá acesso ao painel", async ({ page, browser }) => {
    const url = await createClient(page, { name: uniqueName("pub-iso"), pets: "Thor" });
    const link = await publicLink(page);
    const { ctx, page: cli } = await comoCliente(browser, link);
    await cli.goto(url); // painel do mesmo cliente, mas sem login
    await expect(cli).toHaveURL(/\/login$/);
    await ctx.close();
    await deleteClient(page, url);
  });
});
