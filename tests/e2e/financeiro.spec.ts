import { test, expect } from "@playwright/test";
import { addStay, createClient, deleteClient, expectStay, readSettings, setSettings, uniqueName } from "./helpers";

// Usa o ano de 2031 para não se misturar com dados de verdade nas contas do Financeiro.
const ANO = 2031;
const linha = (page: import("@playwright/test").Page, from: string) =>
  page.getByText(`${from.split("-").reverse().join("/")} →`).locator("..");

test.describe("Calculadora de preço e Financeiro", () => {
  let originalRate = "";
  test.beforeEach(async ({ page }) => {
    originalRate = (await readSettings(page)).rate ?? "";
    await setSettings(page, { rate: "80,00", nights: "7", mode: "pet" });
  });
  test.afterEach(async ({ page }) => {
    await setSettings(page, { rate: originalRate });
  });

  test("calcula o preço ao registrar, desconta a grátis e grava o valor", async ({ page }) => {
    const url = await createClient(page, { name: uniqueName("preço"), pets: "Thor, Mel" });

    await page.getByLabel("Entrada").fill(`${ANO}-08-01`);
    await page.getByLabel("Saída").fill(`${ANO}-08-04`);
    await page.getByLabel("Pets", { exact: true }).fill("2");
    const calc = page.getByTestId("calculadora");
    await expect(calc).toContainText("3 noites × 2 pets = 6 diárias");
    await expect(calc).toContainText("6 × R$ 80,00 = R$ 480,00");
    await expect(page.getByLabel("Valor (R$)")).toHaveValue("480,00");
    await page.getByRole("button", { name: "Registrar", exact: true }).click();
    await expectStay(page, `${ANO}-08-01`, `${ANO}-08-04`);
    await expect(linha(page, `${ANO}-08-01`)).toContainText("R$ 480,00");

    // +2 diárias completam as 7: ainda pagas
    await addStay(page, { from: `${ANO}-08-10`, to: `${ANO}-08-11`, pets: 2 });
    await expectStay(page, `${ANO}-08-10`, `${ANO}-08-11`);
    await expect(linha(page, `${ANO}-08-10`)).toContainText("R$ 160,00");

    // a próxima usa a grátis: 4 diárias, 1 grátis, cobra 3
    await page.getByLabel("Entrada").fill(`${ANO}-08-20`);
    await page.getByLabel("Saída").fill(`${ANO}-08-22`);
    await page.getByLabel("Pets", { exact: true }).fill("2");
    await expect(calc).toContainText("🎁 1 grátis");
    await expect(calc).toContainText("3 × R$ 80,00 = R$ 240,00");
    // valor combinado diferente: o cuidador corrige à mão
    await page.getByLabel("Valor (R$)").fill("200");
    await page.getByRole("button", { name: "Registrar", exact: true }).click();
    await expectStay(page, `${ANO}-08-20`, `${ANO}-08-22`);
    await expect(linha(page, `${ANO}-08-20`)).toContainText("R$ 200,00");

    // corrigir o valor no histórico
    await linha(page, `${ANO}-08-10`).getByText("R$ 160,00 ✎").click();
    await linha(page, `${ANO}-08-10`).getByLabel("Valor cobrado").fill("150,00");
    await linha(page, `${ANO}-08-10`).getByRole("button", { name: "Salvar" }).click();
    await expect(linha(page, `${ANO}-08-10`)).toContainText("R$ 150,00");

    // Financeiro do mês: 480 + 150 + 200 = 830 no app
    await page.goto(`/financeiro?ano=${ANO}&mes=8`);
    const mes = page.getByTestId("mes");
    await expect(mes).toContainText("R$ 830,00");
    await expect(mes).toContainText("nada importado");
    await expect(page.getByText("3 hospedagens, 12 diárias")).toBeVisible();
    await expect(page.getByTestId("ano")).toContainText("R$ 830,00");

    // Petlove: digitar o resumo do mês (sem leitura automática no ambiente de teste, ou corrigindo a leitura)
    await page.goto(`/financeiro/petlove?ano=${ANO}&mes=8`);
    await page.getByRole("button", { name: "Digitar valores" }).click();
    await page.getByRole("radio", { name: "Resumo do período" }).check();
    await page.getByRole("combobox", { name: "Mês" }).selectOption("8");
    await page.getByRole("spinbutton", { name: "Ano" }).fill(String(ANO));
    await page.getByLabel("Recebido (líquido, R$)").fill("R$ 1.170,00");
    await page.getByLabel("Taxas (R$)").fill("130");
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText(`Salvo ✓ agosto de ${ANO}: R$ 1.170,00`)).toBeVisible();

    // consolidado: 830 + 1.170 = 2.000; app 42%, Petlove 59% (arredondado)
    await page.goto(`/financeiro?ano=${ANO}&mes=8`);
    await expect(mes).toContainText("R$ 2.000,00");
    await expect(mes).toContainText("R$ 1.170,00");
    await expect(page.getByTestId("ano")).toContainText("R$ 2.000,00");

    // print do ano inteiro: o ano passa a valer pelo print anual
    await page.goto(`/financeiro/petlove?ano=${ANO}&mes=8`);
    await page.getByRole("button", { name: "Digitar valores" }).click();
    await page.getByRole("radio", { name: "Resumo do período" }).check();
    await page.getByRole("radio", { name: "Ano inteiro" }).check();
    await page.getByRole("spinbutton", { name: "Ano" }).fill(String(ANO));
    await page.getByLabel("Recebido (líquido, R$)").fill("5000");
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText(`Salvo ✓ ano ${ANO}: R$ 5.000,00`)).toBeVisible();
    await page.goto(`/financeiro?ano=${ANO}&mes=8`);
    await expect(page.getByTestId("ano")).toContainText("R$ 5.830,00");
    await expect(page.getByText("R$ 3.830,00 sem detalhe por mês")).toBeVisible();

    // importar o mesmo mês de novo substitui
    await page.goto(`/financeiro/petlove?ano=${ANO}&mes=8`);
    await page.getByRole("button", { name: "Digitar valores" }).click();
    await page.getByRole("radio", { name: "Resumo do período" }).check();
    await page.getByLabel("Recebido (líquido, R$)").fill("1000");
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText(`Substituído ✓ agosto de ${ANO}: R$ 1.000,00`)).toBeVisible();

    // limpar os prints de teste
    await page.goto(`/financeiro?ano=${ANO}&mes=8`);
    await expect(page.getByTestId("mes")).toContainText("R$ 1.830,00");
    await page.getByText(`Resumos do Petlove em ${ANO}`).click();
    for (const name of [/Apagar resumo de agosto/, new RegExp(`Apagar resumo de ${ANO}`)]) {
      await page.getByRole("button", { name }).click();
      await expect(page.getByRole("button", { name })).toHaveCount(0);
    }
    await expect(page.getByTestId("mes")).toContainText("nada importado");
    await deleteClient(page, url);

    // cliente apagado: as hospedagens saem do Financeiro
    await page.goto(`/financeiro?ano=${ANO}&mes=8`);
    await expect(page.getByTestId("mes")).toContainText("R$ 0,00");
  });

  test("reservas do Petlove: somam no mês da entrada e a mesma reserva não conta duas vezes", async ({ page }) => {
    const digitar = async (code: string, entrada: string, liquido: string, bruto: string) => {
      await page.goto(`/financeiro/petlove?ano=${ANO}&mes=10`);
      await page.getByRole("button", { name: "Digitar valores" }).click();
      await page.getByLabel("Código da reserva").fill(code);
      await page.getByLabel("Entrada").fill(entrada);
      await page.getByLabel("Total a receber (R$)").fill(liquido);
      await page.getByLabel("Total da hospedagem (R$)").fill(bruto);
      await page.getByRole("button", { name: "Salvar" }).click();
    };
    // como o Petlove mostra: o líquido vem com sinal de menos
    await digitar("#e2eaa1", `${ANO}-10-18`, "-R$ 450,00", "R$ 600,00");
    await expect(page.getByText(/Salva ✓ reserva .*outubro de 2031.*R\$ 450,00/)).toBeVisible();
    await digitar("#E2EBB2", `${ANO}-10-28`, "75", "100");
    await expect(page.getByText(/Salva ✓/)).toBeVisible();
    await digitar("E2EAA1", `${ANO}-10-18`, "450", "600");
    await expect(page.getByText(/Substituída ✓/)).toBeVisible();

    await page.goto(`/financeiro?ano=${ANO}&mes=10`);
    await expect(page.getByTestId("mes")).toContainText("R$ 525,00");
    await expect(page.getByTestId("ano")).toContainText("R$ 525,00");
    await page.getByText(`Reservas do Petlove em ${ANO}`).click();
    await expect(page.getByText("Taxa do Petlove: R$ 175,00 de R$ 700,00 (25%)")).toBeVisible();

    for (const code of ["E2EAA1", "E2EBB2"]) {
      await page.getByRole("button", { name: `Apagar reserva ${code}` }).click();
      await expect(page.getByRole("button", { name: `Apagar reserva ${code}` })).toHaveCount(0);
    }
    await expect(page.getByTestId("mes")).toContainText("nada importado");
  });

  test("sem valor da diária: registra sem preço e avisa", async ({ page }) => {
    await setSettings(page, { rate: "" });
    const url = await createClient(page, { name: uniqueName("sem preço"), pets: "Thor" });
    await page.getByLabel("Entrada").fill(`${ANO}-09-01`);
    await page.getByLabel("Saída").fill(`${ANO}-09-03`);
    await expect(page.getByTestId("calculadora")).toContainText("Defina o valor da diária em Ajustes");
    await page.getByRole("button", { name: "Registrar", exact: true }).click();
    await expectStay(page, `${ANO}-09-01`, `${ANO}-09-03`);
    await expect(linha(page, `${ANO}-09-01`)).toContainText("sem valor ✎");
    await page.goto(`/financeiro?ano=${ANO}&mes=9`);
    await expect(page.getByText(/1 hospedagem de 2031 sem valor/)).toBeVisible();
    await deleteClient(page, url);
  });
});
