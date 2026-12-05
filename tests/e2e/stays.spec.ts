import { test, expect } from "@playwright/test";
import {
  addStay, createClient, deleteClient, expectStay, giftMissing, giftReady, setSettings, progress, summary, uniqueName, DEFAULTS,
} from "./helpers";

test.describe("Hospedagens e diária grátis (por pet, 7 diárias)", () => {
  test.afterEach(async ({ page }) => {
    await setSettings(page, DEFAULTS);
  });

  test("2 pets x 3 noites = 6 diárias: falta 1", async ({ page }) => {
    const url = await createClient(page, { name: uniqueName("seis"), pets: "Thor, Mel" });
    await addStay(page, { from: "2026-10-01", to: "2026-10-04", pets: 2 });
    await expectStay(page, "2026-10-01", "2026-10-04");
    await expect(summary(page)).toContainText("6 diárias");
    await giftMissing(page, 1);
    await progress(page, 6);
    await deleteClient(page, url);
  });

  test("7 diárias pagas: ganha 1 grátis de saldo (presente aceso no painel e na lista)", async ({ page }) => {
    const name = uniqueName("sete");
    const url = await createClient(page, { name, pets: "Thor" });
    await addStay(page, { from: "2026-10-01", to: "2026-10-08", pets: 1 });
    await expectStay(page, "2026-10-01", "2026-10-08");
    await giftReady(page);
    await progress(page, 0);

    await page.goto("/");
    // quem tem a grátis esperando aparece primeiro na lista, com o presente
    await expect(page.getByRole("link").filter({ hasText: "E2E" }).first()).toContainText(name);
    await expect(page.getByRole("link", { name: new RegExp(name) }).getByRole("img", { name: /grátis/ })).toBeVisible();
    await deleteClient(page, url);
  });

  test("a grátis ganha vira saldo: não sai na mesma hospedagem, só na próxima", async ({ page }) => {
    const url = await createClient(page, { name: uniqueName("oito"), pets: "Thor, Mel" });
    await addStay(page, { from: "2026-10-01", to: "2026-10-04", pets: 2 }); // 6
    await expectStay(page, "2026-10-01", "2026-10-04");
    await addStay(page, { from: "2026-11-10", to: "2026-11-11", pets: 2 }); // +2 pagas = 8: ganha 1
    await expectStay(page, "2026-11-10", "2026-11-11");

    const linha = page.getByText("10/11/2026 → 11/11/2026").locator("..");
    await expect(linha).toContainText("2 diárias");
    await expect(linha).not.toContainText("🎁");
    await expect(linha).not.toContainText("cobrar");
    await giftReady(page);
    await progress(page, 1);

    await addStay(page, { from: "2026-11-20", to: "2026-11-22", pets: 2 }); // 4: a 1ª é grátis
    await expectStay(page, "2026-11-20", "2026-11-22");
    const proxima = page.getByText("20/11/2026 → 22/11/2026").locator("..");
    await expect(proxima).toContainText("🎁 20/11");
    await expect(proxima).toContainText("cobrar 3");
    await giftMissing(page, 3);
    await progress(page, 4);
    await deleteClient(page, url);
  });

  test("estadia longa: usa o saldo que tinha e ganha mais para a próxima", async ({ page }) => {
    const url = await createClient(page, { name: uniqueName("longa"), pets: "Thor" });
    await addStay(page, { from: "2026-01-01", to: "2026-01-09", pets: 1 }); // 8 pagas: saldo 1, contador 1
    await expectStay(page, "2026-01-01", "2026-01-09");
    await addStay(page, { from: "2026-03-01", to: "2026-03-21", pets: 1 }); // 20: 1 grátis + 19 pagas
    await expectStay(page, "2026-03-01", "2026-03-21");
    await expect(summary(page)).toContainText("28 diárias");
    const longa = page.getByText("01/03/2026 → 21/03/2026").locator("..");
    await expect(longa).toContainText("🎁 01/03");
    await expect(longa).toContainText("cobrar 19");
    await giftReady(page, 2); // 1 + 19 = 20 pagas => ganhou 2
    await progress(page, 6);
    await deleteClient(page, url);
  });

  test("apagar uma hospedagem recalcula tudo", async ({ page }) => {
    const url = await createClient(page, { name: uniqueName("apagar"), pets: "Thor" });
    await addStay(page, { from: "2026-10-01", to: "2026-10-09", pets: 1 }); // 8 pagas: saldo 1
    await expectStay(page, "2026-10-01", "2026-10-09");
    await giftReady(page);

    await page.getByRole("button", { name: "Apagar hospedagem" }).click();
    await expect(page.getByText("Nenhuma hospedagem ainda.")).toBeVisible();
    await expect(summary(page)).toContainText("0 diárias");
    await giftMissing(page, 7);
    await deleteClient(page, url);
  });

  test("hospedagem antiga lançada depois entra na ordem certa", async ({ page }) => {
    const url = await createClient(page, { name: uniqueName("ordem"), pets: "Thor" });
    await addStay(page, { from: "2026-06-01", to: "2026-06-08", pets: 1 }); // 7
    await expectStay(page, "2026-06-01", "2026-06-08");
    await addStay(page, { from: "2026-01-01", to: "2026-01-03", pets: 1 }); // 2, mais antiga
    await expectStay(page, "2026-01-01", "2026-01-03");
    // 9 pagas no total (jan 2 + jun 7): ganha 1 de saldo, sobram 2 no contador; nada sai dentro de junho
    await expect(summary(page)).toContainText("9 diárias");
    await expect(page.getByText("01/06/2026 → 08/06/2026").locator("..")).not.toContainText("🎁");
    await giftReady(page);
    await progress(page, 2);
    await deleteClient(page, url);
  });

  test("modo por estadia: 2 pets não dobram a conta", async ({ page }) => {
    await setSettings(page, { mode: "stay" });
    const url = await createClient(page, { name: uniqueName("estadia"), pets: "Thor, Mel" });
    await addStay(page, { from: "2026-10-01", to: "2026-10-04", pets: 2 });
    await expectStay(page, "2026-10-01", "2026-10-04");
    await expect(summary(page)).toContainText("3 diárias");
    await deleteClient(page, url);
  });

  test("Ajustes: ciclo de 3 diárias muda quando o cartão enche", async ({ page }) => {
    await setSettings(page, { nights: "3" });
    const url = await createClient(page, { name: uniqueName("tres"), pets: "Thor" });
    await addStay(page, { from: "2026-10-01", to: "2026-10-04", pets: 1 });
    await expectStay(page, "2026-10-01", "2026-10-04");
    await giftReady(page);
    await progress(page, 0, 3);
    await deleteClient(page, url);
  });
});

test.describe("Travas contra erro de digitação", () => {
  test("saída no mesmo dia ou antes da entrada é recusada", async ({ page }) => {
    const url = await createClient(page, { name: uniqueName("datas"), pets: "Thor" });
    await addStay(page, { from: "2026-10-05", to: "2026-10-05" });
    await expect(page.getByText("A saída precisa ser depois da entrada.")).toBeVisible();
    await expect(page.getByText("Nenhuma hospedagem ainda.")).toBeVisible();
    await deleteClient(page, url);
  });

  test("hospedagem em dobro (período sobreposto) é recusada", async ({ page }) => {
    const url = await createClient(page, { name: uniqueName("dobro"), pets: "Thor" });
    await addStay(page, { from: "2026-10-01", to: "2026-10-04" });
    await expectStay(page, "2026-10-01", "2026-10-04");
    await addStay(page, { from: "2026-10-03", to: "2026-10-06" });
    await expect(page.getByText("Já existe uma hospedagem desse cliente nesse período.")).toBeVisible();
    await expect(page.getByText(/→/)).toHaveCount(1);
    await deleteClient(page, url);
  });

  test("estadias coladas (sai no dia que a outra entra) são aceitas", async ({ page }) => {
    const url = await createClient(page, { name: uniqueName("coladas"), pets: "Thor" });
    await addStay(page, { from: "2026-10-01", to: "2026-10-04" });
    await expectStay(page, "2026-10-01", "2026-10-04");
    await addStay(page, { from: "2026-10-04", to: "2026-10-06" });
    await expectStay(page, "2026-10-04", "2026-10-06");
    await deleteClient(page, url);
  });

  test("mais de 90 noites é recusado (provável ano errado)", async ({ page }) => {
    const url = await createClient(page, { name: uniqueName("longo"), pets: "Thor" });
    await addStay(page, { from: "2026-01-01", to: "2026-12-31" });
    await expect(page.getByText(/máx\. 90 noites/)).toBeVisible();
    await expect(page.getByText("Nenhuma hospedagem ainda.")).toBeVisible();
    await deleteClient(page, url);
  });
});
