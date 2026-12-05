import { test, expect } from "@playwright/test";
import { createClient, deleteClient, publicLink, uniqueName } from "./helpers";

test.describe("Botão de WhatsApp", () => {
  test("com telefone: abre o WhatsApp Web na conversa, com mensagem e link do cartão", async ({ page }) => {
    const name = uniqueName("wa");
    const url = await createClient(page, { name, phone: "(11) 98765-4321", pets: "Thor" });
    const botao = page.getByRole("link", { name: "Enviar no WhatsApp" });
    await expect(botao).toHaveAttribute("target", "_blank");

    const href = new URL((await botao.getAttribute("href"))!);
    expect(href.origin + href.pathname).toBe("https://web.whatsapp.com/send");
    expect(href.searchParams.get("phone")).toBe("5511987654321");
    const texto = href.searchParams.get("text")!;
    expect(texto).toContain(`Oi, ${name}!`);
    expect(texto).toContain("0/7 diárias, faltam 7 para a grátis");
    expect(texto).toContain(await publicLink(page)); // o link do cartão vai na mensagem
    await deleteClient(page, url);
  });

  test("sem telefone: aparece avisando, e não é um link", async ({ page }) => {
    const url = await createClient(page, { name: uniqueName("wa-sem"), pets: "Thor" });
    await expect(page.getByText("WhatsApp sem número")).toBeVisible();
    await expect(page.getByRole("link", { name: "Enviar no WhatsApp" })).toHaveCount(0);

    // cadastrar o número depois faz o botão funcionar
    await page.getByText("Dados do cliente").click();
    await page.getByLabel("WhatsApp").fill("11 91234-5678");
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByRole("link", { name: "Enviar no WhatsApp" })).toBeVisible();
    await deleteClient(page, url);
  });

  test("a mensagem muda quando a próxima diária é grátis", async ({ page }) => {
    const url = await createClient(page, { name: uniqueName("wa-gratis"), phone: "11 98765-4321", pets: "Thor" });
    await page.getByLabel("Entrada").fill("2026-10-01");
    await page.getByLabel("Saída").fill("2026-10-08");
    await page.getByLabel("Pets nesta estadia").fill("1");
    await page.getByRole("button", { name: "Registrar", exact: true }).click();
    await expect(page.getByText("A próxima diária é grátis!")).toBeVisible();

    const href = new URL((await page.getByRole("link", { name: "Enviar no WhatsApp" }).getAttribute("href"))!);
    expect(href.searchParams.get("text")).toContain("na próxima diária você ganha 1 grátis! 🎁");
    await deleteClient(page, url);
  });
});

test.describe("Botão de WhatsApp no celular", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  });

  test("abre o app do WhatsApp (wa.me) em vez do WhatsApp Web", async ({ page }) => {
    const url = await createClient(page, { name: uniqueName("wa-cel"), phone: "11 98765-4321", pets: "Thor" });
    await page.evaluate(() => {
      (window as unknown as { __aberto?: string }).__aberto = undefined;
      window.open = ((u: string) => {
        (window as unknown as { __aberto?: string }).__aberto = u;
        return null;
      }) as typeof window.open;
    });
    await page.getByRole("link", { name: "Enviar no WhatsApp" }).click();
    const aberto = await page.evaluate(() => (window as unknown as { __aberto?: string }).__aberto);
    expect(aberto).toMatch(/^https:\/\/wa\.me\/5511987654321\?text=/);
    await deleteClient(page, url);
  });
});
