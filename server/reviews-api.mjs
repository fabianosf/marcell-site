/**
 * API de depoimentos do site CERO (Node 18+, sem dependências).
 *
 * Público:
 *   GET  /api/reviews          -> depoimentos aprovados
 *   POST /api/reviews          -> envia depoimento (fica "pending")
 *
 * Admin (HTTP Basic, ADMIN_USER / ADMIN_PASSWORD):
 *   GET    /api/admin           -> tela de aprovação
 *   GET    /api/admin/reviews   -> todos os depoimentos
 *   POST   /api/admin/reviews/:id  body {status: approved|rejected|pending}
 *   DELETE /api/admin/reviews/:id
 *
 * Variáveis: PORT (3120), DATA_FILE (caminho do JSON), ADMIN_USER, ADMIN_PASSWORD.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const PORT = Number(process.env.PORT || 3120);
const DATA_FILE = process.env.DATA_FILE || path.join(process.cwd(), "data", "reviews.json");
const ADMIN_USER = process.env.ADMIN_USER || "admin";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const MAX_BODY = 16 * 1024;
const RATE_WINDOW_MS = 60 * 60 * 1000;
const RATE_MAX = 5;
const rateHits = new Map();

const adminHtml = fs.readFileSync(new URL("./admin.html", import.meta.url), "utf8");

const readStore = () => {
  try {
    const data = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    return Array.isArray(data.reviews) ? data : { reviews: [] };
  } catch {
    return { reviews: [] };
  }
};

const writeStore = (store) => {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tmp = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2));
  fs.renameSync(tmp, DATA_FILE);
};

const send = (res, status, contentType, body, extra = {}) => {
  res.writeHead(status, {
    "Content-Type": contentType,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extra,
  });
  res.end(body);
};

const json = (res, status, data) => send(res, status, "application/json; charset=utf-8", JSON.stringify(data));

const readBody = (req) =>
  new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error("body_too_large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });

const parseJson = async (req) => {
  const raw = await readBody(req);
  return raw ? JSON.parse(raw) : {};
};

const cleanText = (value, max) =>
  String(value ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .trim()
    .slice(0, max);

const validateReview = (body) => {
  const name = cleanText(body.name, 60);
  const text = cleanText(body.text, 800);
  const rating = Number(body.rating);
  if (name.length < 2 || text.length < 10) return null;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return null;
  return { name, text, rating };
};

const allowRequest = (ip) => {
  const now = Date.now();
  const hits = (rateHits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (hits.length >= RATE_MAX) {
    rateHits.set(ip, hits);
    return false;
  }
  hits.push(now);
  rateHits.set(ip, hits);
  return true;
};

const safeEqual = (a, b) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

const isAdmin = (req) => {
  if (!ADMIN_PASSWORD) return false;
  const header = req.headers.authorization || "";
  if (!header.startsWith("Basic ")) return false;
  const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
  const sep = decoded.indexOf(":");
  if (sep < 0) return false;
  const user = decoded.slice(0, sep);
  const pass = decoded.slice(sep + 1);
  return safeEqual(user, ADMIN_USER) && safeEqual(pass, ADMIN_PASSWORD);
};

const requireAdmin = (req, res) => {
  if (isAdmin(req)) return true;
  send(res, 401, "application/json; charset=utf-8", JSON.stringify({ error: "unauthorized" }), {
    "WWW-Authenticate": 'Basic realm="CERO avaliacoes"',
  });
  return false;
};

const sortNewest = (a, b) => String(b.createdAt).localeCompare(String(a.createdAt));

const server = http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, "http://localhost");
    const method = req.method;

    if (pathname === "/api/reviews" && method === "GET") {
      const approved = readStore()
        .reviews.filter((r) => r.status === "approved")
        .sort(sortNewest)
        .map(({ id, name, rating, text, createdAt }) => ({ id, name, rating, text, date: createdAt }));
      return json(res, 200, { reviews: approved });
    }

    if (pathname === "/api/reviews" && method === "POST") {
      const ip = String(req.headers["x-real-ip"] || req.socket.remoteAddress || "unknown");
      if (!allowRequest(ip)) return json(res, 429, { error: "rate_limited" });

      let body;
      try {
        body = await parseJson(req);
      } catch (err) {
        return json(res, err.message === "body_too_large" ? 413 : 400, { error: "invalid_body" });
      }

      // Honeypot: campo oculto preenchido por robô -> fingir sucesso sem salvar.
      if (body.website) return json(res, 201, { ok: true });

      const review = validateReview(body);
      if (!review) return json(res, 400, { error: "invalid_review" });

      const store = readStore();
      store.reviews.push({
        id: crypto.randomUUID(),
        ...review,
        status: "pending",
        createdAt: new Date().toISOString(),
      });
      writeStore(store);
      return json(res, 201, { ok: true });
    }

    if (pathname === "/api/admin" && method === "GET") {
      if (!requireAdmin(req, res)) return;
      return send(res, 200, "text/html; charset=utf-8", adminHtml);
    }

    if (pathname === "/api/admin/reviews" && method === "GET") {
      if (!requireAdmin(req, res)) return;
      return json(res, 200, { reviews: readStore().reviews.sort(sortNewest) });
    }

    const match = pathname.match(/^\/api\/admin\/reviews\/([\w-]+)$/);
    if (match && (method === "POST" || method === "DELETE")) {
      if (!requireAdmin(req, res)) return;
      const id = match[1];
      const store = readStore();
      const index = store.reviews.findIndex((r) => r.id === id);
      if (index < 0) return json(res, 404, { error: "not_found" });

      if (method === "DELETE") {
        store.reviews.splice(index, 1);
        writeStore(store);
        return json(res, 200, { ok: true });
      }

      let body;
      try {
        body = await parseJson(req);
      } catch {
        return json(res, 400, { error: "invalid_body" });
      }
      if (!["approved", "rejected", "pending"].includes(body.status)) {
        return json(res, 400, { error: "invalid_status" });
      }
      store.reviews[index].status = body.status;
      writeStore(store);
      return json(res, 200, { ok: true });
    }

    return json(res, 404, { error: "not_found" });
  } catch (err) {
    console.error(err);
    return json(res, 500, { error: "server_error" });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`cero-reviews listening on 127.0.0.1:${PORT}`);
  if (!ADMIN_PASSWORD) console.warn("ADMIN_PASSWORD vazio: painel admin desativado");
});
