import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizePhone, whatsappUrls } from "../../src/lib/whatsapp.ts";

test("aceita os formatos comuns de digitação", () => {
  for (const input of ["11 98765-4321", "(11) 98765-4321", "11987654321", " 11 9 8765 4321 "]) {
    assert.equal(normalizePhone(input), "5511987654321", input);
  }
});

test("não duplica o 55 quando já vem com código do país", () => {
  assert.equal(normalizePhone("+55 11 98765-4321"), "5511987654321");
  assert.equal(normalizePhone("5511987654321"), "5511987654321");
});

test("aceita telefone fixo (10 dígitos)", () => {
  assert.equal(normalizePhone("(11) 3456-7890"), "551134567890");
});

test("rejeita vazio, nulo e número sem DDD", () => {
  for (const input of ["", "   ", null, undefined, "98765-4321", "abc"]) {
    assert.equal(normalizePhone(input as string | null | undefined), null, String(input));
  }
});

test("DDD 55 (Rio Grande do Sul) não é confundido com o código do país", () => {
  // 55 + 9 8765-4321 = 11 dígitos, abaixo de 12: é DDD 55, então ganha o prefixo
  assert.equal(normalizePhone("55 98765-4321"), "5555987654321");
});

test("monta os links do WhatsApp Web e do celular com a mensagem codificada", () => {
  const urls = whatsappUrls("11 98765-4321", "Oi, Ana! 🎁 Veja: https://x.app/c/abc?a=1&b=2");
  assert.ok(urls);
  assert.match(urls.web, /^https:\/\/web\.whatsapp\.com\/send\?phone=5511987654321&text=/);
  assert.match(urls.mobile, /^https:\/\/wa\.me\/5511987654321\?text=/);
  const text = new URL(urls.web).searchParams.get("text");
  assert.equal(text, "Oi, Ana! 🎁 Veja: https://x.app/c/abc?a=1&b=2");
  assert.equal(new URL(urls.mobile).searchParams.get("text"), text);
});

test("sem telefone válido não gera link", () => {
  assert.equal(whatsappUrls(null, "oi"), null);
  assert.equal(whatsappUrls("123", "oi"), null);
});
