// backend de teste local: imita Auth, REST, Storage e a função "conta" do Supabase sobre um Postgres de verdade, com RLS valendo
import { SQL } from "bun"; import { createHmac } from "crypto";
const sql = new SQL("postgres://postgres@127.0.0.1:5544/psi"); const files = new Map<string, any>();
const b64 = (s: any) => Buffer.from(s).toString("base64url"); const SEC = "x";
const jwt = (c: any) => { const h = b64('{"alg":"HS256"}') + "." + b64(JSON.stringify(c)); return h + "." + createHmac("sha256", SEC).update(h).digest("base64url"); };
const claims = (r: Request) => { const t = (r.headers.get("authorization") || "").replace("Bearer ", ""); if (t === "service") return { role: "service_role" }; try { const [a, b, s] = t.split("."); if (createHmac("sha256", SEC).update(a + "." + b).digest("base64url") !== s) return { role: "anon" }; return JSON.parse(Buffer.from(b, "base64url").toString()); } catch { return { role: "anon" }; } };
const H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*", "Content-Type": "application/json" };
const J = (b: any, s = 200) => new Response(b === null ? "" : JSON.stringify(b), { status: s, headers: H });
const q = (i: string) => '"' + i.replace(/[^a-z_0-9]/g, "") + '"', lit = (v: any) => v === null || v === undefined ? "null" : "'" + String(v).replace(/'/g, "''") + "'";
const as = (c: any, text: string) => sql.begin(async (t: any) => { await t.unsafe(`select set_config('request.jwt.claims', ${lit(JSON.stringify(c))}, true)`); await t.unsafe(`set local role ${c.role}`); return await t.unsafe(text); });
function where(p: URLSearchParams) { const w: string[] = []; const one = (k: string, v: string): string => { const i = v.indexOf("."), op = v.slice(0, i), x = v.slice(i + 1); const C = q(k);
    if (op === "in") return `${C}::text in (${x.slice(1, -1).split(",").map(lit).join(",")})`; if (op === "is") return `${C} is ${x === "null" ? "null" : x === "true" ? "true" : "false"}`; if (op === "not") return `not (${one(k, x)})`;
    if (op === "ilike") return `${C}::text ilike ${lit(x.replace(/\*/g, "%"))}`; return `${C} ${({ eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" } as any)[op]} ${lit(x)}`; };
  for (const [k, v] of p) { if (["select", "order", "limit", "on_conflict", "columns"].includes(k)) continue; if (k === "or") { w.push("(" + v.slice(1, -1).split(",").map(z => { const i = z.indexOf("."); return one(z.slice(0, i), z.slice(i + 1)); }).join(" or ") + ")"); continue; } w.push(one(k, v)); } return w.length ? " where " + w.join(" and ") : ""; }
const user = async (w: string) => (await sql.unsafe(`select id,email,raw_user_meta_data as user_metadata from auth.users where ${w}`))[0];
const sess = (u: any) => ({ access_token: jwt({ sub: u.id, email: u.email, role: "authenticated" }), refresh_token: u.id, expires_in: 3600, user: u });
Bun.serve({ port: 5600, async fetch(r) {
  const u = new URL(r.url), P = u.pathname, c: any = claims(r); if (r.method === "OPTIONS") return J(null);
  try {
    if (P.startsWith("/functions/v1/conta")) return await fetch("http://127.0.0.1:5601", { method: "POST", body: await r.text(), headers: r.headers });
    if (P === "/auth/v1/token") { const b = await r.json(); const x = b.refresh_token ? await user(`id=${lit(b.refresh_token)}`) : await user(`email=${lit(b.email)} and encrypted_password=${lit(b.password)}`); return x ? J(sess(x)) : J({ msg: "Invalid login credentials" }, 400); }
    if (P === "/auth/v1/logout") return J(null);
    if (P === "/auth/v1/user") { if (!c.sub) return J({ msg: "invalid JWT" }, 401); if (r.method === "PUT") await sql.unsafe(`update auth.users set encrypted_password=${lit((await r.json()).password)} where id=${lit(c.sub)}`); return J(await user(`id=${lit(c.sub)}`)); }
    if (P.startsWith("/auth/v1/admin/users")) { if (c.role !== "service_role") return J({}, 403); const id = P.split("/")[5]; if (r.method === "GET") return J(await user(`id=${lit(id)}`) || { msg: "x" }); if (r.method === "DELETE") { await sql.unsafe(`delete from auth.users where id=${lit(id)}`); return J({}); } const b = await r.json();
      if (id) { if (b.password) await sql.unsafe(`update auth.users set encrypted_password=${lit(b.password)} where id=${lit(id)}`); if (b.email) await sql.unsafe(`update auth.users set email=${lit(b.email)} where id=${lit(id)}`); return J(await user(`id=${lit(id)}`)); }
      if (await user(`email=${lit(b.email)}`)) return J({ msg: "already registered" }, 422); return J((await sql.unsafe(`insert into auth.users(email,encrypted_password,raw_user_meta_data) values (${lit(b.email)},${lit(b.password)},${lit(JSON.stringify(b.user_metadata))}::jsonb) returning id,email,raw_user_meta_data as user_metadata`))[0]); }
    if (P.startsWith("/rest/v1/rpc/")) { const f = P.slice(13), b = await r.json(); const a = Object.entries(b).map(([k, v]) => `${q(k)} => ${v !== null && typeof v === "object" ? lit(JSON.stringify(v)) + "::jsonb" : lit(v)}`).join(","); const set = (await sql.unsafe(`select bool_or(proretset) s from pg_proc where proname=${lit(f)}`))[0].s;
      const o = await as(c, set ? `select coalesce(json_agg(x),'[]') j from (select * from ${q(f)}(${a})) x` : `select to_json(${q(f)}(${a})) j`); return J(o[0].j ?? null); }
    if (P.startsWith("/rest/v1/")) { const t = q(P.slice(9)), W = where(u.searchParams); let s = "";
      const wrap = (x: string) => `with r as (${x}) select coalesce(json_agg(r),'[]') j from r`;
      if (r.method === "HEAD") { const n = (await as(c, `select count(*)::int n from ${t}${W}`))[0].n; return new Response(null, { status: 200, headers: { ...H, "Content-Range": `*/${n}` } }); }
      if (r.method === "GET") { const sel = (u.searchParams.get("select") || "*"), o = u.searchParams.get("order"), l = u.searchParams.get("limit"); s = `select coalesce(json_agg(r),'[]') j from (select ${sel === "*" ? "*" : sel.split(",").map(x => q(x.trim())).join(",")} from ${t}${W}${o ? " order by " + o.split(",").map(x => q(x.split(".")[0]) + (x.includes(".desc") ? " desc" : "")).join(",") : ""}${l ? " limit " + +l : ""}) r`; }
      else if (r.method === "DELETE") s = wrap(`delete from ${t}${W} returning *`);
      else { const b = await r.json(), rows = [].concat(b) as any[], K = Object.keys(rows[0]), src = lit(JSON.stringify(rows)); const ret = (r.headers.get("prefer") || "").includes("representation") ? " returning *" : " returning 1 as ok";
        if (r.method === "PATCH") s = wrap(`update ${t} set ${K.map(k => `${q(k)}=${b[k] !== null && typeof b[k] === "object" ? lit(JSON.stringify(b[k])) : lit(b[k])}`).join(",")}${W}${ret}`);
        else { const oc = u.searchParams.get("on_conflict"); s = wrap(`insert into ${t}(${K.map(q).join(",")}) select ${K.map(q).join(",")} from json_populate_recordset(null::public.${t}, ${src})${oc ? ` on conflict (${q(oc)}) do update set ${K.map(k => `${q(k)}=excluded.${q(k)}`).join(",")}` : ""}${ret}`); } }
      const o = (await as(c, s))[0].j; if ((r.headers.get("accept") || "").includes("pgrst.object")) return o.length === 1 ? J(o[0]) : J({ code: "PGRST116", details: `The result contains ${o.length} rows`, message: "" }, 406); return J(o, r.method === "POST" ? 201 : 200); }
    if (P.startsWith("/storage/v1/object/")) { const p = decodeURIComponent(P.slice(19));
      if (p.startsWith("public/") || p.startsWith("dl/")) { const f = files.get(p.replace(/^(public|dl)\//, "")); return f ? new Response(f.b, { headers: { ...H, "Content-Type": f.t } }) : J({}, 404); }
      if (p.startsWith("sign/")) { const k = p.slice(5), i = k.indexOf("/"); const o = await as(c, `select 1 from storage.objects where bucket_id=${lit(k.slice(0, i))} and name=${lit(k.slice(i + 1))}`); return o.length ? J({ signedURL: "/object/dl/" + k }) : J({ message: "Object not found" }, 400); }
      if (r.method === "DELETE") { const { prefixes } = await r.json(); await as(c, `delete from storage.objects where bucket_id=${lit(p)} and name in (${prefixes.map(lit).join(",")})`); return J([]); }
      const i = p.indexOf("/"); await as(c, `insert into storage.objects(bucket_id,name) values (${lit(p.slice(0, i))},${lit(p.slice(i + 1))})`); files.set(p, { b: await r.arrayBuffer(), t: r.headers.get("content-type") }); return J({ Key: p }); }
    return J({ message: "rota " + P }, 404);
  } catch (e: any) { return J({ message: e.message, code: e.errno }, /permission|security/.test(e.message) ? 403 : 400); } } });
