// Mercado Pago de mentira para o E2E: cria cobrança, mostra uma "página de pagamento" e responde a consulta.
//   node tests/support/mock-mercadopago.cjs                                    sobe o servidor na porta 4998
//   NODE_OPTIONS="--require ./tests/support/mock-mercadopago.cjs" next start   desvia api.mercadopago.com para ele
// Só para testar: nada disso roda em produção.
const PORT = 4998;
if (require.main !== module) {
  const real = globalThis.fetch;
  globalThis.fetch = (url, init) =>
    real(typeof url === "string" ? url.replace("https://api.mercadopago.com", `http://localhost:${PORT}`) : url, init);
} else {
  const prefs = new Map();
  const payments = new Map();
  let n = 1000 + (Date.now() % 1e9);
  require("http")
    .createServer(async (req, res) => {
      const url = new URL(req.url, `http://localhost:${PORT}`);
      let body = "";
      for await (const ch of req) body += ch;
      const json = (code, o) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
      const m = url.pathname.match(/^\/v1\/payments\/(\d+)$/);
      if (req.method === "POST" && /^\/checkout\/preferences\/?$/.test(url.pathname)) {
        const id = String(++n);
        prefs.set(id, JSON.parse(body));
        return json(201, { id, init_point: `http://localhost:${PORT}/checkout?pref=${id}` });
      }
      if (m) return payments.has(m[1]) ? json(200, payments.get(m[1])) : json(404, { message: "Payment not found", status: 404 });
      if (url.pathname === "/checkout") {
        const id = url.searchParams.get("pref");
        const p = prefs.get(id);
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        return res.end(`<h1>${p.items[0].title}</h1><p>R$ ${p.items[0].unit_price}</p>` +
          ["approved", "in_process", "rejected"].map((s) => `<a href="/pay?pref=${id}&status=${s}">${s}</a> `).join(""));
      }
      if (url.pathname === "/pay") {
        const p = prefs.get(url.searchParams.get("pref"));
        const id = String(++n);
        payments.set(id, { id: Number(id), status: url.searchParams.get("status"), external_reference: p.external_reference,
          currency_id: "BRL", transaction_amount: p.items[0].unit_price, transaction_amount_refunded: 0, payment_type_id: "bank_transfer" });
        res.writeHead(302, { location: `${p.back_urls.success}?payment_id=${id}&status=approved` }); // o status da URL mente de propósito
        return res.end();
      }
      // o teste muda um pagamento "por fora" (ex.: Pix confirmado depois, estorno)
      if (url.pathname === "/set") { Object.assign(payments.get(url.searchParams.get("id")), JSON.parse(body)); return json(200, {}); }
      json(404, {});
    })
    .listen(PORT, () => console.log("mock mercado pago on", PORT));
}
