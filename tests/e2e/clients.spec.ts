import { test, expect } from "@playwright/test";
import { createClient, deleteClient, uniqueName } from "./helpers";

test.describe("Clientes e pets", () => {
  test("cadastrar cliente com dois pets: aparece na lista com 0/7", async ({ page }) => {
    const name = uniqueName("cadastro");
    const url = await createClient(page, { name, phone: "11 98765-4321", pets: "Thor, Mel" });

    await expect(page.getByText("🐾 Thor")).toBeVisible();
    await expect(page.getByText("🐾 Mel")).toBeVisible();
    await expect(page.getByText("Nenhuma hospedagem registrada.")).toBeVisible();

    await page.goto("/");
    const card = page.getByRole("link", { name: new RegExp(name) });
    await expect(card).toContainText("Thor, Mel");
    await expect(card).toContainText("0/7");
    await deleteClient(page, url);
  });

  test("nome vazio não cadastra (campo obrigatório)", async ({ page }) => {
    await page.goto("/clientes/novo");
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page).toHaveURL(/\/clientes\/novo$/);
  });

  test("cliente sem WhatsApp e sem pets é aceito", async ({ page }) => {
    const name = uniqueName("minimo");
    const url = await createClient(page, { name });
    await expect(page.getByRole("heading", { name })).toBeVisible();
    await deleteClient(page, url);
  });

  test("editar dados, adicionar e remover pet", async ({ page }) => {
    const name = uniqueName("edicao");
    const url = await createClient(page, { name, pets: "Rex" });

    await page.getByPlaceholder("Nome do pet").fill("Luna");
    await page.getByPlaceholder("Espécie (opcional)").fill("gata");
    await page.getByRole("button", { name: "Adicionar" }).click();
    await expect(page.getByText("🐾 Luna")).toBeVisible();
    await expect(page.getByText("· gata")).toBeVisible();

    await page.getByText("🐾 Rex").locator("..").getByRole("button", { name: "remover" }).click();
    await expect(page.getByText("🐾 Rex")).toHaveCount(0);

    const novoNome = name + " Silva";
    await page.getByText("Dados do cliente").click();
    await page.getByLabel("Nome do tutor").fill(novoNome);
    await page.getByLabel("WhatsApp").fill("21 99999-0000");
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByRole("heading", { name: novoNome })).toBeVisible();

    await page.goto("/");
    await expect(page.getByRole("link", { name: new RegExp(novoNome) })).toBeVisible();
    await deleteClient(page, url);
  });

  test("excluir cliente exige confirmação e some da lista", async ({ page }) => {
    const name = uniqueName("exclusao");
    const url = await createClient(page, { name, pets: "Bob" });

    await page.getByText("Dados do cliente").click();
    // sem marcar "Confirmo" o formulário não envia
    await page.getByRole("button", { name: /Excluir cliente/ }).click();
    await expect(page).toHaveURL(url);

    await page.getByLabel("Confirmo").check();
    await page.getByRole("button", { name: /Excluir cliente/ }).click();
    await page.waitForURL(/\/$/);
    await expect(page.getByRole("link", { name: new RegExp(name) })).toHaveCount(0);
    // o link antigo do painel agora não existe mais
    const resp = await page.goto(url);
    expect(resp?.status()).toBe(404);
  });
});
