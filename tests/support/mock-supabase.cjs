// Mini-emulador do Supabase (só o subconjunto que o app usa), para rodar os testes E2E
// SEM internet e sem projeto Supabase: fala com um Postgres local que tenha o schema aplicado.
//   PG* (PGHOST, PGPORT, PGUSER, PGDATABASE)  banco local
//   MOCK_USER_ID / MOCK_EMAIL / MOCK_PASSWORD  o usuário do cuidador (o id precisa existir em auth.users)
// NÃO é seguro nem completo: serve só para testar. Em produção o app fala com o Supabase de verdade.
const http = require("http");
const { Pool, types } = require("pg");
types.setTypeParser(1082, (v) => v);
const pool = new Pool({
  host: process.env.PGHOST ?? "/var/tmp/pgtest",
  port: Number(process.env.PGPORT ?? 54329),
  user: process.env.PGUSER ?? "postgres",
  database: process.env.PGDATABASE ?? "app",
});
const USER = process.env.MOCK_USER_ID ?? "11111111-1111-1111-1111-111111111111";
const EMAIL = process.env.MOCK_EMAIL ?? "rafael@teste.dev";
const PASSWORD = process.env.MOCK_PASSWORD ?? "senha123";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (sub) =>
  `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, role: "authenticated", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600, email: EMAIL })}.sig`;
const user = { id: USER, aud: "authenticated", role: "authenticated", email: EMAIL, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };

function subFrom(req) {
  const a = req.headers.authorization || "";
  try {
    return JSON.parse(Buffer.from(a.split(" ")[1].split(".")[1], "base64url")).sub || null;
  } catch {
    return null;
  }
}
// chave secreta de mentira (SUPABASE_SECRET_KEY=mock-secret): papel service_role
const isServer = (req) => req.headers.authorization === "Bearer mock-secret";
const q = (s) => '"' + s.split('"').join('""') + '"';

async function asRole(sub, fn, server = false) {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`set local role ${server ? "service_role" : sub ? "authenticated" : "anon"}`);
    if (sub) await c.query("select set_config('request.jwt.claim.sub', $1, true)", [sub]);
    const r = await fn(c);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}

function where(params, vals) {
  const parts = [];
  for (const [k, v] of params) {
    if (["select", "order", "on_conflict", "columns", "limit"].includes(k)) continue;
    const [op, ...rest] = v.split(".");
    if (op !== "eq" && op !== "gt") throw new Error("op " + op);
    vals.push(rest.join("."));
    parts.push(`${q(k)} ${op === "gt" ? ">" : "="} $${vals.length}`);
  }
  return parts.length ? " where " + parts.join(" and ") : "";
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    let body = "";
    for await (const ch of req) body += ch;
    const send = (code, obj) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(obj === undefined ? "" : JSON.stringify(obj));
    };
    try {
      if (url.pathname === "/auth/v1/token") {
        const { email, password } = JSON.parse(body);
        if (password !== PASSWORD || email !== EMAIL)
          return send(400, { error: "invalid_grant", error_description: "Invalid login credentials", code: "invalid_credentials" });
        return send(200, { access_token: jwt(USER), token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r1", user });
      }
      if (url.pathname === "/auth/v1/user") return subFrom(req) ? send(200, user) : send(401, { msg: "no" });
      if (url.pathname === "/auth/v1/logout") return send(204);
      if (url.pathname.startsWith("/auth/v1/.well-known")) return send(200, { keys: [] });
      const sub = subFrom(req);
      const m = url.pathname.match(/^\/rest\/v1\/(rpc\/)?(\w+)$/);
      if (!m) return send(404, {});
      const single = (req.headers.accept || "").includes("pgrst.object");
      const out = await asRole(sub, async (c) => {
        if (m[1]) {
          const args = body ? JSON.parse(body) : {};
          const keys = Object.keys(args);
          const r = await c.query(
            `select ${q(m[2])}(${keys.map((k, i) => `${q(k)} => $${i + 1}`).join(",")}) as v`,
            keys.map((k) => args[k]),
          );
          return r.rows[0].v;
        }
        const t = q(m[2]);
        const vals = [];
        if (req.method === "GET") {
          let sql = `select * from ${t}` + where(url.searchParams, vals);
          const o = url.searchParams.get("order");
          if (o) {
            const [col, dir] = o.split(".");
            sql += ` order by ${q(col)} ${dir === "desc" ? "desc" : "asc"}`;
          }
          return (await c.query(sql, vals)).rows;
        }
        if (req.method === "POST") {
          let rows = JSON.parse(body);
          if (!Array.isArray(rows)) rows = [rows];
          const all = [];
          for (const row of rows) {
            const ks = Object.keys(row);
            const vs = ks.map((k) => row[k]);
            let sql = `insert into ${t} (${ks.map(q).join(",")}) values (${ks.map((_, i) => "$" + (i + 1)).join(",")})`;
            if ((req.headers.prefer || "").includes("merge-duplicates"))
              sql += ` on conflict (owner_id) do update set ${ks.map((k) => `${q(k)} = excluded.${q(k)}`).join(",")}`;
            all.push(...(await c.query(sql + " returning *", vs)).rows);
          }
          return all;
        }
        if (req.method === "PATCH") {
          const row = JSON.parse(body);
          const ks = Object.keys(row);
          ks.forEach((k) => vals.push(row[k]));
          const sql = `update ${t} set ${ks.map((k, i) => `${q(k)} = $${i + 1}`).join(",")}` + where(url.searchParams, vals) + " returning *";
          return (await c.query(sql, vals)).rows;
        }
        if (req.method === "DELETE") return (await c.query(`delete from ${t}` + where(url.searchParams, vals) + " returning *", vals)).rows;
      }, isServer(req));
      if (single && Array.isArray(out)) {
        if (out.length === 1) return send(200, out[0]);
        return send(406, { code: "PGRST116", message: "0 rows", details: "", hint: null });
      }
      return send(200, out);
    } catch (e) {
      console.error(req.method, req.url, e.message);
      return send(400, { code: e.code || "X", message: e.message, details: null, hint: null });
    }
  })
  .listen(54321, () => console.log("mock supabase on 54321"));
