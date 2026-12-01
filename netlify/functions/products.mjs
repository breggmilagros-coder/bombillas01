import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";

// Variables de entorno (Site settings > Environment variables):
//   ADMIN_PASSWORD  contraseña del panel
//   SESSION_SECRET  texto largo y aleatorio para firmar la sesión (opcional, si falta se usa ADMIN_PASSWORD)
const PASS = process.env.ADMIN_PASSWORD || "";
const SECRET = process.env.SESSION_SECRET || PASS;
const TTL = 12 * 3600; // la sesión dura 12 horas

const json = (o, status = 200, headers = {}) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", ...headers } });
const sign = (p) => crypto.createHmac("sha256", SECRET).update(p).digest("base64url");
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest();

function isAuth(req) {
  const m = (req.headers.get("cookie") || "").match(/(?:^|; )sess=([^;]+)/);
  if (!m || !SECRET) return false;
  const [exp, sig] = m[1].split(".");
  if (!exp || !sig) return false;
  const a = Buffer.from(sig), b = Buffer.from(sign(exp));
  return a.length === b.length && crypto.timingSafeEqual(a, b) && Number(exp) > Date.now();
}

export default async (req) => {
  const path = new URL(req.url).pathname;
  const store = getStore("site");
  const imgs = getStore("images");

  if (path === "/api/content" && req.method === "GET") {
    const data = (await store.get("content", { type: "json" })) || {};
    // El CDN guarda la respuesta 2 minutos: así casi no se ejecuta la función ni se lee el blob.
    return json(data, 200, {
      "cache-control": "public, max-age=0, must-revalidate",
      "netlify-cdn-cache-control": "public, s-maxage=120, stale-while-revalidate=3600",
    });
  }

  const im = path.match(/^\/api\/img\/([a-z0-9]{8,40})$/);
  if (im && req.method === "GET") {
    const r = await imgs.getWithMetadata(im[1], { type: "arrayBuffer" });
    if (!r) return json({ error: "No encontrado" }, 404);
    // Cada foto tiene un nombre único que nunca cambia: se guarda un año en el navegador y en el CDN.
    return new Response(r.data, { headers: {
      "content-type": (r.metadata && r.metadata.type) || "image/jpeg",
      "cache-control": "public, max-age=31536000, immutable",
      "netlify-cdn-cache-control": "public, s-maxage=31536000, immutable",
      "x-content-type-options": "nosniff",
    } });
  }

  if (path === "/api/upload" && req.method === "POST") {
    if (!isAuth(req)) return json({ error: "Sesión vencida. Volvé a ingresar." }, 401);
    const type = (req.headers.get("content-type") || "").split(";")[0].trim();
    if (!["image/jpeg", "image/png", "image/webp"].includes(type)) return json({ error: "Formato no permitido." }, 415);
    const buf = await req.arrayBuffer();
    if (!buf.byteLength) return json({ error: "Archivo vacío." }, 400);
    if (buf.byteLength > 1500000) return json({ error: "La imagen es demasiado pesada." }, 413);
    const key = crypto.randomBytes(12).toString("hex");
    await imgs.set(key, buf, { metadata: { type } });
    return json({ url: "/api/img/" + key });
  }

  if (path === "/api/session") return json({ ok: isAuth(req) }, 200, { "cache-control": "no-store" });

  if (path === "/api/login" && req.method === "POST") {
    if (!PASS) return json({ error: "Falta configurar ADMIN_PASSWORD en Netlify." }, 500);
    let body = {};
    try { body = await req.json(); } catch {}
    if (!crypto.timingSafeEqual(sha(body.password || ""), sha(PASS))) {
      await new Promise((r) => setTimeout(r, 800)); // frena la fuerza bruta
      return json({ error: "Contraseña incorrecta." }, 401);
    }
    const exp = String(Date.now() + TTL * 1000);
    return json({ ok: true }, 200, {
      "set-cookie": `sess=${exp}.${sign(exp)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${TTL}`,
    });
  }

  if (path === "/api/logout" && req.method === "POST")
    return json({ ok: true }, 200, { "set-cookie": "sess=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0" });

  if (path === "/api/content" && req.method === "PUT") {
    if (!isAuth(req)) return json({ error: "Sesión vencida. Volvé a ingresar." }, 401);
    const text = await req.text();
    if (text.length > 200000) return json({ error: "Contenido demasiado grande." }, 413);
    let d;
    try { d = JSON.parse(text); } catch { return json({ error: "JSON inválido." }, 400); }
    if (!d || !Array.isArray(d.products) || typeof d.texts !== "object" || typeof d.settings !== "object")
      return json({ error: "Formato inválido." }, 400);
    d.products.forEach((p) => {
      if (typeof p.img !== "string" || p.img.length > 500 || !/^(\/api\/img\/[a-z0-9]+|https?:\/\/\S+)$/i.test(p.img)) p.img = "";
    });
    await store.setJSON("content", d);
    // Borra las fotos subidas que ya no usa ningún producto (así no se acumulan en Blobs).
    const used = new Set(d.products.map((p) => (p.img.match(/^\/api\/img\/([a-z0-9]+)$/) || [])[1]).filter(Boolean));
    const { blobs } = await imgs.list();
    await Promise.all(blobs.filter((b) => !used.has(b.key)).map((b) => imgs.delete(b.key)));
    return json({ ok: true });
  }

  return json({ error: "No encontrado" }, 404);
};

export const config = { path: ["/api/content", "/api/session", "/api/login", "/api/logout", "/api/upload", "/api/img/*"] };
