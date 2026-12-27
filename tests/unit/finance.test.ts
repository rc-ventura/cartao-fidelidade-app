import { test } from "node:test";
import assert from "node:assert/strict";
import { share, summarizeYear, parseDayMonth } from "../../src/lib/finance.ts";

const stays = [
  { check_in: "2026-01-10", amount_cents: 40000, units: 5 },
  { check_in: "2026-01-20", amount_cents: 16000, units: 2 },
  { check_in: "2026-03-05", amount_cents: null, units: 3 }, // antiga, sem valor
  { check_in: "2025-12-30", amount_cents: 99999, units: 1 }, // outro ano
];

test("app: soma por mês da entrada e no ano; conta as sem valor", () => {
  const y = summarizeYear(2026, stays, []);
  assert.equal(y.months[0].app, 56000);
  assert.equal(y.months[0].appUnits, 7);
  assert.equal(y.months[0].appStays, 2);
  assert.equal(y.months[2].app, 0);
  assert.equal(y.months[2].appUnits, 3);
  assert.equal(y.app, 56000);
  assert.equal(y.appUnits, 10);
  assert.equal(y.missingAmount, 1);
  assert.equal(y.petlove, null);
  assert.equal(y.petloveSource, "none");
  assert.equal(y.total, 56000);
});

test("Petlove só com prints de mês: ano = soma dos meses; consolidado mês a mês", () => {
  const y = summarizeYear(2026, stays, [
    { period_kind: "month", year: 2026, month: 1, net_cents: 30000 },
    { period_kind: "month", year: 2026, month: 2, net_cents: 10000 },
    { period_kind: "month", year: 2025, month: 1, net_cents: 77777 },
  ]);
  assert.equal(y.months[0].petlove, 30000);
  assert.equal(y.months[0].total, 86000);
  assert.equal(y.months[1].petlove, 10000);
  assert.equal(y.months[2].petlove, null);
  assert.equal(y.petlove, 40000);
  assert.equal(y.petloveSource, "months");
  assert.equal(y.total, 96000);
});

test("Petlove com print do ano: o ano vale pelo print anual, sem contar em dobro", () => {
  const y = summarizeYear(2026, stays, [
    { period_kind: "month", year: 2026, month: 1, net_cents: 30000 },
    { period_kind: "year", year: 2026, month: 0, net_cents: 100000 },
  ]);
  assert.equal(y.petlove, 100000);
  assert.equal(y.petloveSource, "year");
  assert.equal(y.petloveUnassigned, 70000);
  assert.equal(y.months[0].petlove, 30000);
  assert.equal(y.total, 156000);
});

test("percentual", () => {
  assert.equal(share(1, 3), 33);
  assert.equal(share(0, 0), 0);
});

test("reservas do Petlove somam no mês da entrada", () => {
  const bookings = [
    { code: "A", check_in: "2026-10-18", gross_cents: 60000, net_cents: 45000 },
    { code: "B", check_in: "2026-10-28", gross_cents: 10000, net_cents: 7500 },
    { code: "C", check_in: "2026-11-02", gross_cents: null, net_cents: 1000 },
    { code: "D", check_in: "2025-10-18", gross_cents: 9900, net_cents: 9900 },
  ];
  const y = summarizeYear(2026, [], [], bookings);
  assert.equal(y.months[9].petlove, 52500);
  assert.equal(y.months[9].petloveSource, "bookings");
  assert.equal(y.petlove, 53500);
  assert.deepEqual(y.petloveFees, { gross: 70000, net: 52500, bookings: 2 });

  // mês com resumo próprio: vale o resumo, sem somar as reservas em cima
  const z = summarizeYear(2026, [], [{ period_kind: "month", year: 2026, month: 10, net_cents: 60000 }], bookings);
  assert.equal(z.months[9].petlove, 60000);
  assert.equal(z.petlove, 61000);
});

test("data como o Petlove mostra, sem ano", () => {
  assert.equal(parseDayMonth("18 out", "2026-12-27"), "2026-10-18");
  assert.equal(parseDayMonth("28 dez", "2026-12-27"), "2026-12-28");
  assert.equal(parseDayMonth("03 jan", "2026-12-27"), "2027-01-03");
  assert.equal(parseDayMonth("28 dez", "2027-01-05"), "2026-12-28");
  assert.equal(parseDayMonth("5 de março de 2025", "2026-12-27"), "2025-03-05");
  assert.equal(parseDayMonth("07/01/26", "2026-12-27"), "2026-01-07");
  assert.equal(parseDayMonth("31 fev", "2026-12-27"), null);
  assert.equal(parseDayMonth("", "2026-12-27"), null);
});
