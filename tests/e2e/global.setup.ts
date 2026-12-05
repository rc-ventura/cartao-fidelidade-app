import { test as setup, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { AUTH_FILE, DEFAULTS, readSettings, setSettings, SETTINGS_FILE } from "./helpers";

setup("entrar, guardar as Ajustes atuais e usar o padrão dos testes", async ({ page }) => {
  const email = process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  if (!email || !password) throw new Error("Defina E2E_EMAIL e E2E_PASSWORD (usuário do cuidador).");

  mkdirSync("tests/e2e/.auth", { recursive: true });
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Clientes" })).toBeVisible();
  await page.context().storageState({ path: AUTH_FILE });

  writeFileSync(SETTINGS_FILE, JSON.stringify(await readSettings(page)));
  await setSettings(page, DEFAULTS);
});
