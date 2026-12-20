/**
 * NS TRADE — Talent Pool API
 * ---------------------------------------------------------------------------
 * Dipakai oleh dua halaman:
 *   • career.nst-vip.id        (nstrade-career.html) → lowongan + form lamaran
 *   • career.nst-vip.id/admin  (talent-admin.html)   → dashboard admin (butuh kunci)
 *
 * Semua data disimpan di D1 (binding TALENT_DB, fallback CAMPAIGN_DB).
 * Tabel dibuat otomatis dari readme/talent-pool.sql saat pertama kali dipakai.
 *
 * Endpoint publik:
 *   GET  /api/talent/jobs
 *   POST /api/talent/apply          (multipart/form-data)
 *
 * Endpoint admin (header X-Admin-Key):
 *   GET  /api/talent/admin/session
 *   GET  /api/talent/admin/jobs
 *   POST /api/talent/admin/jobs          (tambah / ubah)
 *   POST /api/talent/admin/jobs/delete
 *   GET  /api/talent/admin/candidates
 *   POST /api/talent/admin/candidates/update
 *   POST /api/talent/admin/candidates/delete
 *   GET  /api/talent/admin/resume?id=
 */

import { Buffer } from "node:buffer";
import SCHEMA_SQL from "../../readme/talent-pool.sql";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
// Satu baris D1 maksimal 2 MB, jadi file dipecah. Kelipatan 3 supaya base64 tanpa padding di tengah.
const CHUNK_BYTES = 1200000;
const HOUR_MS = 3600000;
const DAY_MS = 24 * HOUR_MS;
const MAX_APPLY_PER_HOUR = 8; // per alamat IP; longgar karena IP seluler sering dipakai bersama
const RETENTION_DAYS = 365; // harus sama dengan teks di form nstrade-career.html
const ALLOWED_EXT = ["pdf", "doc", "docx", "png", "jpg", "jpeg", "webp"];
const STATUSES = ["new", "shortlist", "interview", "hired", "rejected"];
const MAX_TAGS = 10;
const MAX_TAG_LEN = 28;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extra,
    },
  });
}

function db(env) {
  return env.TALENT_DB || env.CAMPAIGN_DB || null;
}

function safeJson(value, fallback) {
  try {
    const parsed = JSON.parse(value);
    return parsed == null ? fallback : parsed;
  } catch {
    return fallback;
  }
}

function str(value, max) {
  return String(value == null ? "" : value).trim().slice(0, max);
}

function cleanTags(value) {
  let list = value;
  if (typeof value === "string") {
    try { list = JSON.parse(value); } catch { list = value.split(","); }
  }
  if (!Array.isArray(list)) list = [];
  const out = [];
  for (const item of list) {
    const tag = str(item, MAX_TAG_LEN).replace(/[\\"]/g, "").trim();
    if (tag && !out.some((t) => t.toLowerCase() === tag.toLowerCase())) out.push(tag);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

function adminKey(env) {
  return env.TALENT_ADMIN_KEY || env.DASHBOARD_KEY || "";
}

/** Perbandingan sederhana yang tidak berhenti di karakter pertama. */
function sameSecret(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function isAdmin(request, env) {
  return sameSecret(request.headers.get("x-admin-key") || "", adminKey(env));
}

/** Email atau nomor WhatsApp yang dirapikan; null kalau bukan keduanya. */
function cleanContact(value) {
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return value.toLowerCase();
  const phone = value.replace(/[\s().-]/g, "");
  return /^\+?\d{9,15}$/.test(phone) ? phone : null;
}

/** Link http(s) yang valid; "linkedin.com/in/nama" otomatis diberi https://. */
function cleanLink(value) {
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const link = new URL(withScheme);
    const ok = /^https?:$/.test(link.protocol) && link.hostname.includes(".");
    return ok ? link.href : null;
  } catch {
    return null;
  }
}

/** Sidik IP (bukan IP asli) untuk membatasi spam. */
async function ipFingerprint(request, env) {
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${adminKey(env)}|${ip}`));
  return Buffer.from(digest).toString("hex").slice(0, 32);
}

/* ------------------------------------------------------------------ */
/* Tabel: dibuat otomatis bila belum ada                               */
/* ------------------------------------------------------------------ */

let schemaReady = false;

async function tableExists(store, name) {
  return !!(await store.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").bind(name).first());
}

async function ensureSchema(store) {
  if (schemaReady) return;
  // talent_apply_log adalah tabel terakhir di file SQL.
  if (!(await tableExists(store, "talent_apply_log"))) {
    const hadJobs = await tableExists(store, "jobs");
    const statements = SCHEMA_SQL.replace(/^\s*--.*$/gm, "")
      .replace(/\s--\s.*$/gm, "")
      .split(/;\s*$/m)
      .map((sql) => sql.trim())
      // Jangan munculkan lagi lowongan awal yang sudah dihapus admin.
      .filter((sql) => sql && !(hadJobs && /^INSERT/i.test(sql)));
    await store.batch(statements.map((sql) => store.prepare(sql)));
  }
  schemaReady = true;
}

/* ------------------------------------------------------------------ */
/* Notifikasi Telegram (aktif hanya jika kedua secret diisi)           */
/* ------------------------------------------------------------------ */

async function notifyTeam(env, roleLabel, adminUrl) {
  const token = env.TALENT_TELEGRAM_BOT_TOKEN;
  const chatId = env.TALENT_TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;
  try {
    // Sengaja tanpa nama/kontak pelamar: data pribadi tetap di database sendiri.
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: `Lamaran baru masuk\nPosisi: ${roleLabel}\n\nBuka: ${adminUrl}`,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error("[talent] telegram", res.status, await res.text());
  } catch (err) {
    console.error("[talent] telegram", err && err.name);
  }
}

/* ------------------------------------------------------------------ */
/* Pembersihan harian (dipanggil cron di capi.js)                      */
/* ------------------------------------------------------------------ */

export async function cleanupTalent(env) {
  const store = db(env);
  if (!store) return;
  await ensureSchema(store);
  const now = Date.now();
  await store.batch([
    store.prepare("DELETE FROM candidates WHERE status != 'hired' AND created_at < ?").bind(now - RETENTION_DAYS * DAY_MS),
    store
      .prepare("DELETE FROM candidate_file_chunks WHERE created_at < ? AND candidate_id NOT IN (SELECT id FROM candidates)")
      .bind(now - DAY_MS),
    store.prepare("DELETE FROM talent_apply_log WHERE ts < ?").bind(now - DAY_MS),
  ]);
}

function couponCode() {
  // ID acak yang ramah dibaca (bukan berurutan).
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let out = "";
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

function publicJob(row) {
  return {
    id: row.id,
    title: row.title,
    type: row.type || "",
    location: row.location || "",
    summary: row.summary || "",
    tags: safeJson(row.tags, []),
  };
}

/* ------------------------------------------------------------------ */
/* Router                                                              */
/* ------------------------------------------------------------------ */

export async function handleTalent(request, env, ctx, url) {
  try {
    return await routeTalent(request, env, ctx, url);
  } catch (err) {
    // Jangan pernah membuat halaman publik error hanya karena DB belum siap.
    console.error("[talent]", err);
    return json(
      { ok: false, code: "server_error", message: "Layanan sedang sibuk. Coba lagi sebentar." },
      500
    );
  }
}

async function routeTalent(request, env, ctx, url) {
  const path = url.pathname;

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }

  const store = db(env);
  if (!store) {
    return json({ ok: false, code: "not_connected", message: "Database belum terhubung." }, 503);
  }

  await ensureSchema(store);

  // ---- public ----
  if (path === "/api/talent/jobs" && request.method === "GET") {
    return listPublicJobs(store);
  }

  if (path === "/api/talent/apply" && request.method === "POST") {
    return apply(store, request, env, ctx, url);
  }

  // ---- admin ----
  if (path.startsWith("/api/talent/admin/")) {
    if (!adminKey(env)) {
      return json({ ok: false, code: "not_configured", message: "TALENT_ADMIN_KEY belum di-set." }, 503);
    }
    if (!isAdmin(request, env)) {
      return json({ ok: false, code: "unauthorized" }, 401);
    }

    if (path === "/api/talent/admin/session" && request.method === "GET") {
      return json({ ok: true });
    }
    if (path === "/api/talent/admin/jobs" && request.method === "GET") {
      return listAdminJobs(store);
    }
    if (path === "/api/talent/admin/jobs" && request.method === "POST") {
      return saveJob(store, request);
    }
    if (path === "/api/talent/admin/jobs/delete" && request.method === "POST") {
      return deleteJob(store, request);
    }
    if (path === "/api/talent/admin/candidates" && request.method === "GET") {
      return listCandidates(store, url);
    }
    if (path === "/api/talent/admin/candidates/update" && request.method === "POST") {
      return updateCandidate(store, request);
    }
    if (path === "/api/talent/admin/candidates/delete" && request.method === "POST") {
      return deleteCandidate(store, request);
    }
    if (path === "/api/talent/admin/resume" && request.method === "GET") {
      return downloadResume(store, url);
    }
  }

  return json({ ok: false, message: "Not Found" }, 404);
}

/* ------------------------------------------------------------------ */
/* Public                                                              */
/* ------------------------------------------------------------------ */

async function listPublicJobs(store) {
  const { results } = await store
    .prepare("SELECT id, title, type, location, summary, tags FROM jobs WHERE is_open = 1 ORDER BY sort ASC, created_at ASC")
    .all();
  return json({ ok: true, jobs: (results || []).map(publicJob) });
}

async function apply(store, request, env, ctx, url) {
  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ ok: false, message: "Format lamaran tidak dikenali." }, 400);
  }

  // Honeypot: field ini tidak pernah diisi manusia.
  if (str(form.get("website"), 200)) {
    return json({ ok: true, id: null });
  }

  const name = str(form.get("name"), 80);
  const contact = cleanContact(str(form.get("contact"), 120));
  const pitch = str(form.get("pitch"), 800);
  const portfolioRaw = str(form.get("portfolio"), 300);
  const portfolio = portfolioRaw ? cleanLink(portfolioRaw) : "";
  const role = str(form.get("role"), 80) || "future";

  const checks = {
    risk: form.get("chk_risk") === "on" || form.get("chk_risk") === "true",
    edu: form.get("chk_edu") === "on" || form.get("chk_edu") === "true",
    process: form.get("chk_process") === "on" || form.get("chk_process") === "true",
  };

  if (name.length < 2) return json({ ok: false, message: "Nama terlalu pendek." }, 400);
  if (!contact) return json({ ok: false, message: "Isi email atau nomor WhatsApp yang valid." }, 400);
  if (pitch.length < 20) return json({ ok: false, message: "Ceritakan sedikit lebih banyak (min. 20 karakter)." }, 400);
  if (!checks.risk || !checks.edu || !checks.process) {
    return json({ ok: false, message: "Semua pernyataan pemahaman wajib dicentang." }, 400);
  }
  if (portfolio === null) {
    return json({ ok: false, message: "Link portofolio tidak valid. Contoh: linkedin.com/in/nama" }, 400);
  }

  let job = null;
  if (role !== "future") {
    job = await store.prepare("SELECT id, title FROM jobs WHERE id = ? AND is_open = 1").bind(role).first();
    if (!job) return json({ ok: false, message: "Posisi ini sudah ditutup." }, 400);
  }

  const jobId = job ? job.id : null;
  const roleLabel = job ? job.title : "Future roles";

  // Cegah spam/duplikat: kontak sama untuk posisi sama dalam 24 jam.
  const since = Date.now() - DAY_MS;
  const dup = await store
    .prepare("SELECT id FROM candidates WHERE contact = ? AND COALESCE(job_id,'') = ? AND created_at >= ? LIMIT 1")
    .bind(contact, jobId || "", since)
    .first();
  if (dup) return json({ ok: true, duplicate: true });

  // File (opsional).
  let file = null;
  const upload = form.get("resume");
  if (upload && typeof upload === "object" && typeof upload.size === "number" && upload.size > 0) {
    const ext = (upload.name || "").split(".").pop().toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) {
      return json({ ok: false, message: "Format file harus PDF, DOC, DOCX, atau gambar." }, 400);
    }
    if (upload.size > MAX_FILE_BYTES) {
      return json({ ok: false, message: "File maksimal 5 MB. Silakan lampirkan link sebagai gantinya." }, 400);
    }
    file = {
      name: str(upload.name, 120) || "resume",
      type: upload.type || "application/octet-stream",
      size: upload.size,
      bytes: Buffer.from(await upload.arrayBuffer()),
    };
  }

  if (!portfolio && !file) {
    return json({ ok: false, message: "Lampirkan file atau tempel link portofolio." }, 400);
  }

  const id = crypto.randomUUID();
  const ts = Date.now();

  // Batas spam: catat dulu, baru hitung, supaya kiriman serentak tetap terhitung.
  const ipHash = await ipFingerprint(request, env);
  await store.prepare("INSERT INTO talent_apply_log (ip_hash, ts) VALUES (?, ?)").bind(ipHash, ts).run();
  const recent = await store
    .prepare("SELECT COUNT(*) AS n FROM talent_apply_log WHERE ip_hash = ? AND ts >= ?")
    .bind(ipHash, ts - HOUR_MS)
    .first();
  if (recent.n > MAX_APPLY_PER_HOUR) {
    return json({ ok: false, message: "Terlalu banyak lamaran dari jaringan ini. Coba lagi sekitar 1 jam lagi." }, 429);
  }

  // File dulu, kandidat terakhir: kalau file gagal, pelamar bisa mengirim ulang
  // tanpa dianggap duplikat. Sisa potongan file dibersihkan cron.
  if (file) {
    for (let seq = 0; seq * CHUNK_BYTES < file.size; seq++) {
      const part = file.bytes.subarray(seq * CHUNK_BYTES, (seq + 1) * CHUNK_BYTES);
      await store
        .prepare("INSERT INTO candidate_file_chunks (candidate_id, seq, data, created_at) VALUES (?, ?, ?, ?)")
        .bind(id, seq, part.toString("base64"), ts)
        .run();
    }
  }

  await store
    .prepare(
      `INSERT INTO candidates
        (id, job_id, role_label, name, contact, pitch, checklist, portfolio_url,
         resume_name, resume_type, resume_size, status, tags, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', '[]', NULL, ?, ?)`
    )
    .bind(
      id, jobId, roleLabel, name, contact, pitch,
      JSON.stringify(checks), portfolio || null,
      file ? file.name : null, file ? file.type : null, file ? file.size : null,
      ts, ts
    )
    .run();

  ctx.waitUntil(notifyTeam(env, roleLabel, `${url.origin}/admin`));

  return json({ ok: true });
}

/* ------------------------------------------------------------------ */
/* Admin — jobs                                                        */
/* ------------------------------------------------------------------ */

async function listAdminJobs(store) {
  const { results } = await store
    .prepare("SELECT * FROM jobs ORDER BY sort ASC, created_at ASC")
    .all();
  return json({
    ok: true,
    jobs: (results || []).map((row) => ({
      ...publicJob(row),
      is_open: row.is_open === 1,
      sort: row.sort || 0,
    })),
  });
}

async function saveJob(store, request) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, message: "Body tidak valid." }, 400); }

  const id = str(body.id, 60);
  const title = str(body.title, 120);
  if (title.length < 2) return json({ ok: false, message: "Judul posisi wajib diisi." }, 400);

  const patch = {
    title,
    type: str(body.type, 40) || "Full-time",
    location: str(body.location, 60) || "Remote",
    summary: str(body.summary, 600),
    tags: JSON.stringify(cleanTags(body.tags)),
    is_open: body.is_open === false ? 0 : 1,
  };
  const ts = Date.now();

  if (id) {
    const existing = await store.prepare("SELECT id FROM jobs WHERE id = ?").bind(id).first();
    if (!existing) return json({ ok: false, message: "Lowongan tidak ditemukan." }, 404);
    await store
      .prepare("UPDATE jobs SET title=?, type=?, location=?, summary=?, tags=?, is_open=?, updated_at=? WHERE id=?")
      .bind(patch.title, patch.type, patch.location, patch.summary, patch.tags, patch.is_open, ts, id)
      .run();
    return json({ ok: true, id });
  }

  const newId = couponCode().toLowerCase();
  const maxRow = await store.prepare("SELECT COALESCE(MAX(sort), 0) AS m FROM jobs").first();
  await store
    .prepare(
      "INSERT INTO jobs (id, title, type, location, summary, tags, is_open, sort, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    )
    .bind(newId, patch.title, patch.type, patch.location, patch.summary, patch.tags, patch.is_open, (maxRow?.m || 0) + 1, ts, ts)
    .run();
  return json({ ok: true, id: newId });
}

async function deleteJob(store, request) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, message: "Body tidak valid." }, 400); }
  const id = str(body.id, 60);
  if (!id) return json({ ok: false, message: "ID kosong." }, 400);
  await store.prepare("DELETE FROM jobs WHERE id = ?").bind(id).run();
  return json({ ok: true });
}

/* ------------------------------------------------------------------ */
/* Admin — candidates                                                  */
/* ------------------------------------------------------------------ */

async function listCandidates(store, url) {
  const status = str(url.searchParams.get("status"), 20);
  const jobId = str(url.searchParams.get("job"), 60);
  const tag = str(url.searchParams.get("tag"), MAX_TAG_LEN);
  const q = str(url.searchParams.get("q"), 80);
  const limit = Math.min(300, Math.max(1, parseInt(url.searchParams.get("limit") || "200", 10) || 200));

  const where = [];
  const args = [];

  if (status && STATUSES.includes(status)) {
    where.push("status = ?");
    args.push(status);
  }
  if (jobId === "future") {
    where.push("job_id IS NULL");
  } else if (jobId) {
    where.push("job_id = ?");
    args.push(jobId);
  }
  if (tag) {
    const safe = tag.replace(/[%_\\]/g, "");
    where.push("tags LIKE ?");
    args.push(`%"${safe}"%`);
  }
  if (q) {
    where.push("(name LIKE ? OR contact LIKE ? OR pitch LIKE ? OR role_label LIKE ?)");
    const like = `%${q.replace(/[%_\\]/g, "")}%`;
    args.push(like, like, like, like);
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const { results } = await store
    .prepare(
      `SELECT id, job_id, role_label, name, contact, pitch, checklist, portfolio_url,
              resume_name, resume_size, status, tags, note, created_at, updated_at
       FROM candidates ${whereSql}
       ORDER BY created_at DESC LIMIT ?`
    )
    .bind(...args, limit)
    .all();

  const counts = {};
  for (const s of STATUSES) counts[s] = 0;
  const countRes = await store.prepare("SELECT status, COUNT(*) AS n FROM candidates GROUP BY status").all();
  for (const row of countRes.results || []) counts[row.status] = row.n;

  const tagRes = await store.prepare("SELECT tags FROM candidates WHERE tags IS NOT NULL AND tags != '[]'").all();
  const tagSet = new Map();
  for (const row of tagRes.results || []) {
    for (const t of safeJson(row.tags, [])) {
      if (typeof t === "string" && t) tagSet.set(t.toLowerCase(), t);
    }
  }

  return json({
    ok: true,
    candidates: (results || []).map((row) => ({
      ...row,
      checklist: safeJson(row.checklist, {}),
      tags: safeJson(row.tags, []),
      has_resume: !!row.resume_name,
    })),
    counts,
    tags: Array.from(tagSet.values()).sort((a, b) => a.localeCompare(b)),
  });
}

async function updateCandidate(store, request) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, message: "Body tidak valid." }, 400); }

  const id = str(body.id, 60);
  if (!id) return json({ ok: false, message: "ID kosong." }, 400);

  const existing = await store
    .prepare("SELECT id, status, tags, note FROM candidates WHERE id = ?")
    .bind(id)
    .first();
  if (!existing) return json({ ok: false, message: "Kandidat tidak ditemukan." }, 404);

  const status = STATUSES.includes(body.status) ? body.status : existing.status;
  const tags = body.tags !== undefined ? JSON.stringify(cleanTags(body.tags)) : existing.tags;
  const note = body.note !== undefined ? str(body.note, 2000) : existing.note;

  await store
    .prepare("UPDATE candidates SET status=?, tags=?, note=?, updated_at=? WHERE id=?")
    .bind(status, tags, note, Date.now(), id)
    .run();

  return json({ ok: true, id, status, tags: safeJson(tags, []), note });
}

async function deleteCandidate(store, request) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, message: "Body tidak valid." }, 400); }
  const id = str(body.id, 60);
  if (!id) return json({ ok: false, message: "ID kosong." }, 400);
  await store.batch([
    store.prepare("DELETE FROM candidate_file_chunks WHERE candidate_id = ?").bind(id),
    store.prepare("DELETE FROM candidates WHERE id = ?").bind(id),
  ]);
  return json({ ok: true });
}

async function downloadResume(store, url) {
  const id = str(url.searchParams.get("id"), 60);
  if (!id) return json({ ok: false, message: "ID kosong." }, 400);

  const row = await store
    .prepare("SELECT resume_name, resume_type FROM candidates WHERE id = ?")
    .bind(id)
    .first();
  const parts = [];
  for (let seq = 0; row && row.resume_name; seq++) {
    const chunk = await store
      .prepare("SELECT data FROM candidate_file_chunks WHERE candidate_id = ? AND seq = ?")
      .bind(id, seq)
      .first();
    if (!chunk) break;
    parts.push(Buffer.from(chunk.data, "base64"));
  }
  if (!parts.length) return json({ ok: false, message: "File tidak ada." }, 404);

  return new Response(Buffer.concat(parts), {
    headers: {
      "Content-Type": row.resume_type || "application/octet-stream",
      // Nama asli dipasang oleh talent-admin.html; header hanya menerima ASCII.
      "Content-Disposition": 'attachment; filename="resume"',
      "Cache-Control": "no-store",
    },
  });
}
