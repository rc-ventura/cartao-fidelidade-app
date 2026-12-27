import assert from "node:assert/strict";
import { test } from "node:test";
import { paymentResult, payOptions, toCents } from "../../src/lib/payments.ts";

test("cliente escolhe pagar tudo ou 50%", () => {
  assert.deepEqual(payOptions(64000, 0), [{ part: "full", cents: 64000 }, { part: "half", cents: 32000 }]);
});

test("depois da metade só falta o restante, e as partes somam o total (ímpar também)", () => {
  const [, half] = payOptions(16001, 0);
  assert.equal(half.cents, 8001);
  assert.deepEqual(payOptions(16001, half.cents), [{ part: "rest", cents: 8000 }]);
});

test("nada a pagar: quitada, paga a mais ou sem valor", () => {
  for (const [t, r] of [[100, 100], [100, 150], [0, 0]]) assert.deepEqual(payOptions(t, r), []);
});

test("situação do Mercado Pago vira recado; o desconhecido nunca é 'aprovado'", () => {
  assert.equal(paymentResult("approved"), "aprovado");
  assert.equal(paymentResult("in_process"), "pendente");
  for (const s of ["rejected", "cancelled", "refunded", undefined]) assert.equal(paymentResult(s), "falhou");
});

test("reais viram centavos sem erro de arredondamento", () => {
  assert.equal(toCents(80.01), 8001);
  assert.equal(toCents(1.15), 115);
  assert.equal(toCents(undefined), 0);
});
