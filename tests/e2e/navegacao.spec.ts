import { test, expect } from "@playwright/test";
import { addStay, createClient, deleteClient, expectStay, uniqueName } from "./helpers";

test.describe("Navegação", () => {
  test("abas de baixo levam às telas e marcam a atual", async ({ page }) => {
    await page.goto("/");
    const abas = page.getByRole("navigation", { name: "Principal" });
    for (const nome of ["Hospedagens", "Financeiro", "Mais", "Clientes"]) {
      await abas.getByRole("link", { name: nome }).click();
      await expect(page.getByRole("heading", { name: nome, exact: true, level: 1 })).toBeVisible();
      await expect(abas.getByRole("link", { name: nome })).toHaveAttribute("aria-current", "page");
    }
  });

  test("busca por tutor ou pet (sem ligar para acento) e filtro de diária grátis", async ({ page }) => {
    const name = uniqueName("José busca");
    const url = await createClient(page, { name, pets: "Pipoca" });
    await page.goto("/");
    const item = page.getByRole("link", { name: new RegExp(name) });
    const busca = page.getByRole("searchbox");
    for (const termo of ["jose busca", "pipoca"]) {
      await busca.fill(termo);
      await expect(item).toBeVisible();
    }
    await page.getByRole("button", { name: "Com diária grátis" }).click();
    await expect(item).toHaveCount(0);
    await page.getByRole("button", { name: "Todos" }).click();
    await busca.fill("não existe ninguém assim");
    await expect(page.getByText("Nenhum cliente encontrado.")).toBeVisible();
    await deleteClient(page, url);
  });

  test("hospedagem aparece só na aba certa e abre o cliente", async ({ page }) => {
    const name = uniqueName("abas");
    const url = await createClient(page, { name, pets: "Nina" });
    await addStay(page, { from: "2020-03-01", to: "2020-03-03" });
    await expectStay(page, "2020-03-01", "2020-03-03");

    await page.goto("/hospedagens?ver=proximas");
    await expect(page.getByRole("link", { name: new RegExp(name) })).toHaveCount(0);
    await page.getByRole("link", { name: /Concluídas/ }).click();
    const item = page.getByRole("link", { name: new RegExp(name) });
    await expect(item).toContainText("01/03/2020 → 03/03/2020");
    await expect(item).toContainText("2 diárias");
    await item.click();
    await expect(page).toHaveURL(url);
    await deleteClient(page, url);
  });
});
