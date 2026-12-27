import { test } from "node:test";
import assert from "node:assert/strict";
import { centsToInput, formatBRL, nightsBetween, parseBRL, previewStay, stayUnits } from "../../src/lib/pricing.ts";

test("noites entre datas (sem fuso; saída antes da entrada = 0)", () => {
  assert.equal(nightsBetween("2026-10-01", "2026-10-04"), 3);
  assert.equal(nightsBetween("2026-12-31", "2027-01-02"), 2);
  assert.equal(nightsBetween("2026-03-07", "2026-03-09"), 2); // horário de verão não atrapalha
  assert.equal(nightsBetween("2026-10-04", "2026-10-01"), 0);
  assert.equal(nightsBetween("2026-10-04", ""), 0);
});

test("diárias por pet x por estadia", () => {
  assert.equal(stayUnits(3, 2, "pet"), 6);
  assert.equal(stayUnits(3, 2, "stay"), 3);
  assert.equal(stayUnits(3, 0, "pet"), 3);
});

test("calculadora: cliente novo paga tudo", () => {
  assert.deepEqual(previewStay([], { check_in: "2026-10-01", units: 6 }, 7), { free: 0, paid: 6 });
});

test("calculadora: 7 pagas viram 1 grátis só na PRÓXIMA hospedagem", () => {
  // a que completa as 7 não ganha desconto nela mesma
  assert.deepEqual(previewStay([{ check_in: "2026-10-01", nights: 6 }], { check_in: "2026-11-10", units: 2 }, 7), { free: 0, paid: 2 });
  // a seguinte usa o saldo
  const hist = [{ check_in: "2026-11-10", nights: 2 }, { check_in: "2026-10-01", nights: 6 }]; // painel manda mais recente primeiro
  assert.deepEqual(previewStay(hist, { check_in: "2026-11-20", units: 4 }, 7), { free: 1, paid: 3 });
});

test("calculadora: saldo acumulado abate várias diárias", () => {
  // 14 pagas numa estadia = 2 grátis de saldo
  assert.deepEqual(previewStay([{ check_in: "2026-01-01", nights: 14 }], { check_in: "2026-02-01", units: 3 }, 7), { free: 2, paid: 1 });
});

test("calculadora: hospedagem antiga lançada depois entra na ordem da data", () => {
  // já existe uma de 7 em novembro; lançar 3 em outubro: outubro vem antes, paga tudo
  assert.deepEqual(previewStay([{ check_in: "2026-11-01", nights: 7 }], { check_in: "2026-10-01", units: 3 }, 7), { free: 0, paid: 3 });
});

test("dinheiro: formata em reais", () => {
  assert.equal(formatBRL(0), "R$ 0,00");
  assert.equal(formatBRL(8000), "R$ 80,00");
  assert.equal(formatBRL(123456), "R$ 1.234,56");
  assert.equal(formatBRL(100000000), "R$ 1.000.000,00");
  assert.equal(centsToInput(123456), "1234,56");
  assert.equal(centsToInput(null), "");
});

test("dinheiro: lê o que se digita e o que aparece no print", () => {
  assert.equal(parseBRL("80"), 8000);
  assert.equal(parseBRL("80,5"), 8050);
  assert.equal(parseBRL("80,50"), 8050);
  assert.equal(parseBRL("R$ 1.234,56"), 123456);
  assert.equal(parseBRL("R$\u00a01.234,56"), 123456);
  assert.equal(parseBRL("1.234"), 123400); // ponto de milhar
  assert.equal(parseBRL("1234.56"), 123456);
  assert.equal(parseBRL("1,234.56"), 123456);
  assert.equal(parseBRL("12.345.678,90"), 1234567890);
  assert.equal(parseBRL(""), null);
  assert.equal(parseBRL(null), null);
  assert.equal(parseBRL("abc"), null);
  assert.equal(parseBRL("1e5"), null);
});
