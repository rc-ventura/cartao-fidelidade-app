import { test, expect } from "@playwright/test";
import { DEFAULTS, setSettings } from "./helpers";

test.describe("Ajustes", () => {
  test.afterEach(async ({ page }) => {
    await setSettings(page, DEFAULTS);
  });

  test("salvar e reabrir mantém os valores", async ({ page }) => {
    await setSettings(page, { business_name: "Casa do Thor E2E", nights: "5", mode: "stay" });
    await page.goto("/configuracoes");
    await expect(page.getByLabel("Nome que aparece no cartão")).toHaveValue("Casa do Thor E2E");
    await expect(page.getByLabel(/Diárias pagas até a próxima/)).toHaveValue("5");
    await expect(page.getByRole("radio", { name: /Por estadia/ })).toBeChecked();
  });

  test("o padrão é por pet", async ({ page }) => {
    await page.goto("/configuracoes");
    await expect(page.getByRole("radio", { name: /Por pet/ })).toBeChecked();
  });

  test("valor inválido (0 diárias) não é aceito pelo formulário", async ({ page }) => {
    await page.goto("/configuracoes");
    await page.getByLabel(/Diárias pagas até a próxima/).fill("0");
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page).toHaveURL(/\/configuracoes$/);
    await expect(page.getByText("Salvo ✓")).toHaveCount(0);
  });
});
