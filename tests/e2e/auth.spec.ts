import { test, expect } from "@playwright/test";

// Aqui NÃO usamos a sessão salva: o visitante chega sem login.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Acesso ao painel", () => {
  for (const rota of ["/", "/clientes/novo", "/hospedagens", "/financeiro", "/mais", "/configuracoes"]) {
    test(`visitante em ${rota} é mandado para o login`, async ({ page }) => {
      await page.goto(rota);
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole("button", { name: "Entrar" })).toBeVisible();
    });
  }

  test("senha errada mostra erro e não entra", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("E-mail").fill(process.env.E2E_EMAIL!);
    await page.getByLabel("Senha").fill("senha-errada-123");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByText("E-mail ou senha inválidos.")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("e-mail inexistente mostra o mesmo erro (não revela quem é cadastrado)", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("E-mail").fill("ninguem@exemplo.com");
    await page.getByLabel("Senha").fill("qualquer-coisa-123");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByText("E-mail ou senha inválidos.")).toBeVisible();
  });

  test("login correto abre a lista de clientes e Sair fecha o painel", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("E-mail").fill(process.env.E2E_EMAIL!);
    await page.getByLabel("Senha").fill(process.env.E2E_PASSWORD!);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("heading", { name: "Clientes" })).toBeVisible();

    await page.getByRole("link", { name: "Mais" }).click();
    await page.getByRole("button", { name: "Sair" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
  });
});
