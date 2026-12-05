import { defineConfig, devices } from "@playwright/test";

// Testes de ponta a ponta no navegador (tela de celular).
//   E2E_BASE_URL   endereço do app (padrão http://localhost:3000)
//   E2E_EMAIL / E2E_PASSWORD   usuário do cuidador (obrigatórios)
//   PLAYWRIGHT_CHROMIUM_PATH   opcional: usar um Chromium já instalado
// Os testes criam clientes "E2E ..." e apagam no fim; as Ajustes voltam ao que estavam.
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1, // todos usam o mesmo usuário e as mesmas Ajustes
  fullyParallel: false,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 8_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "off",
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
      : {},
  },
  projects: [
    { name: "setup", testMatch: /global\.setup\.ts/, teardown: "cleanup" },
    {
      name: "cleanup",
      testMatch: /global\.teardown\.ts/,
      use: { storageState: "tests/e2e/.auth/state.json" },
    },
    {
      name: "celular",
      testIgnore: /global\.(setup|teardown)\.ts/,
      dependencies: ["setup"],
      use: { ...devices["Pixel 7"], storageState: "tests/e2e/.auth/state.json" },
    },
  ],
});
