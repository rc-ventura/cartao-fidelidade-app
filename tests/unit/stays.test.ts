import assert from "node:assert/strict";
import { test } from "node:test";
import { stayTab } from "../../src/lib/stays.ts";

test("situação da hospedagem: entrada e saída de hoje contam como em andamento", () => {
  const s = { check_in: "2026-10-10", check_out: "2026-10-12" };
  assert.equal(stayTab(s, "2026-10-09"), "proximas");
  assert.equal(stayTab(s, "2026-10-10"), "andamento");
  assert.equal(stayTab(s, "2026-10-12"), "andamento");
  assert.equal(stayTab(s, "2026-10-13"), "concluidas");
});
