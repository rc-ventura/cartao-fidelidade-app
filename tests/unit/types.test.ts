import { test } from "node:test";
import assert from "node:assert/strict";
import { formatDate, plural } from "../../src/lib/types.ts";

test("formatDate converte ISO para dd/mm/aaaa sem mexer em fuso", () => {
  assert.equal(formatDate("2026-12-05"), "05/12/2026");
  assert.equal(formatDate("2026-01-01"), "01/01/2026");
  assert.equal(formatDate("2026-12-05T23:59:59Z"), "05/12/2026");
});

test("plural concorda no singular e no plural", () => {
  assert.equal(plural(0, "diária", "diárias"), "0 diárias");
  assert.equal(plural(1, "diária", "diárias"), "1 diária");
  assert.equal(plural(2, "diária", "diárias"), "2 diárias");
});
