import { test as teardown } from "@playwright/test";
import { readFileSync } from "node:fs";
import { deleteClient, setSettings, SETTINGS_FILE, type Settings } from "./helpers";

teardown("apagar sobras e devolver as Ajustes", async ({ page }) => {
  // Sobras de execuções que falharam no meio
  for (let guard = 0; guard < 50; guard++) {
    await page.goto("/");
    const leftover = page.getByRole("link", { name: /^E2E / }).first();
    if (!(await leftover.count())) break;
    await leftover.click();
    await page.waitForURL(/\/clientes\/[0-9a-f-]{36}$/);
    await deleteClient(page, page.url());
  }
  const original: Settings = JSON.parse(readFileSync(SETTINGS_FILE, "utf8"));
  await setSettings(page, original);
});
