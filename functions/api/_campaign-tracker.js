/**
 * NS TRADE — Campaign Analytics (khusus funding-campaign)
 * -------------------------------------------------------
 * Modul ini dipakai oleh functions/api/capi.js (satu-satunya Worker entrypoint).
 *
 *   POST /api/track   → menerima event dari /campaign-track.js
 *   GET  /api/stats   → angka agregat untuk /funding-campaign-analytics
 *
 * Penyimpanan: Cloudflare D1 (binding CAMPAIGN_DB).
 * Kalau binding belum dipasang, endpoint tetap aman:
 *   - /api/track  → 204 (event dibuang, halaman campaign tidak terganggu)
 *   - /api/stats  → { ok:false, code:"not_connected" }
 * Jadi situs tidak akan pernah error karena analytics belum disiapkan.
 */

const DAY_MS = 86400000;
const WIB_OFFSET_MS = 7 * 3600000; // kampanye ini untuk audience Indonesia (WIB)

const EVENTS = new Set([
  "page_view",
  "scroll",
  "section_view",
  "cta_click",
  "engagement",
  "page_exit",
]);

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

/** Tanggal (YYYY-MM-DD) menurut WIB. */
function wibDay(ts) {
  return new Date(ts + WIB_OFFSET_MS).toISOString().slice(0, 10);
}

function daysAgoDay(days) {
  return wibDay(Date.now() - days * DAY_MS);
}

function browserFromUA(ua) {
  if (!ua) return "unknown";
  if (/Edg\//.test(ua)) return "Edge";
  if (/OPR\/|Opera/.test(ua)) return "Opera";
  if (/SamsungBrowser/.test(ua)) return "Samsung";
  if (/Chrome\//.test(ua)) return "Chrome";
  if (/Firefox\//.test(ua)) return "Firefox";
  if (/Safari\//.test(ua)) return "Safari";
  if (/bot|crawler|spider/i.test(ua)) return "Bot";
  return "Lainnya";
}

function deviceFromUA(ua, fallback) {
  if (fallback === "mobile" || fallback === "tablet" || fallback === "desktop") return fallback;
  if (!ua) return "unknown";
  if (/iPad|Tablet/i.test(ua)) return "tablet";
  if (/Mobi|Android|iPhone/i.test(ua)) return "mobile";
  return "desktop";
}

function clampInt(v, min, max, dflt) {
  const n = parseInt(v, 10);
  if (isNaN(n)) return dflt;
  return Math.min(max, Math.max(min, n));
}

/* ------------------------------------------------------------------ */
/* POST /api/track                                                     */
/* ------------------------------------------------------------------ */

export async function handleTrack(request, env, ctx) {
  if (request.method !== "POST") {
    return json({ ok: false, message: "Method Not Allowed" }, 405);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, message: "Invalid JSON" }, 400);
  }

  const name = String(body.name || "");
  if (!EVENTS.has(name)) {
    return json({ ok: false, message: "Unknown event" }, 400);
  }

  const db = env.CAMPAIGN_DB;
  // Belum disiapkan → terima dengan tenang, jangan ganggu halaman campaign.
  if (!db) return new Response(null, { status: 204 });

  const ts = Date.now();
  const ua = request.headers.get("user-agent") || "";
  const cf = request.cf || {};
  const utm = body.utm || {};

  const row = {
    ts,
    day: wibDay(ts),
    name,
    label: body.label ? String(body.label).slice(0, 80) : null,
    session: body.session ? String(body.session).slice(0, 64) : null,
    path: body.path ? String(body.path).slice(0, 120) : null,
    referrer: body.referrer ? String(body.referrer).slice(0, 200) : null,
    utmSource: utm.source ? String(utm.source).slice(0, 60) : null,
    utmMedium: utm.medium ? String(utm.medium).slice(0, 60) : null,
    utmCampaign: utm.campaign ? String(utm.campaign).slice(0, 80) : null,
    country: cf.country || null,
    device: deviceFromUA(ua, body.device),
    browser: browserFromUA(ua),
    value: typeof body.value === "number" && isFinite(body.value) ? Math.round(body.value) : null,
  };

  const write = db
    .prepare(
      `INSERT INTO events
        (ts, day, name, label, session, path, referrer, utm_source, utm_medium, utm_campaign, country, device, browser, value)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      row.ts, row.day, row.name, row.label, row.session, row.path, row.referrer,
      row.utmSource, row.utmMedium, row.utmCampaign, row.country, row.device, row.browser, row.value
    )
    .run()
    .catch(() => null); // DB error tidak boleh terlihat oleh pengunjung

  // Jangan tahan respons: balas dulu, simpan di belakang.
  if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(write);

  return new Response(null, { status: 204 });
}

/* ------------------------------------------------------------------ */
/* GET /api/stats                                                      */
/* ------------------------------------------------------------------ */

export async function handleStats(request, env) {
  const url = new URL(request.url);

  // Kalau DASHBOARD_KEY di-set, dashboard wajib ?key=...
  const key = env.DASHBOARD_KEY;
  if (key && url.searchParams.get("key") !== key) {
    return json({ ok: false, code: "unauthorized" }, 401);
  }

  const db = env.CAMPAIGN_DB;
  if (!db) return json({ ok: false, code: "not_connected" });

  const daysParam = url.searchParams.get("days");
  const all = daysParam === "all" || daysParam === "0";
  const days = all ? 365 : clampInt(daysParam, 1, 365, 14);
  const from = daysAgoDay(all ? 365 : days);

  const q = (sql, ...args) => db.prepare(sql).bind(...args).all();

  try {
    const [
      totalsRes,
      dailyRes,
      devicesRes,
      sourcesRes,
      ctasRes,
      sectionsRes,
      scrollRes,
      dwellRes,
      funnelRes,
      countriesRes,
      browsersRes,
    ] = await Promise.all([
      q(
        `SELECT
           SUM(CASE WHEN name='page_view' THEN 1 ELSE 0 END)      AS views,
           COUNT(DISTINCT CASE WHEN name='page_view' THEN session END) AS sessions,
           SUM(CASE WHEN name='cta_click' THEN 1 ELSE 0 END)      AS clicks,
           COUNT(DISTINCT CASE WHEN name='cta_click' THEN session END) AS clickSessions
         FROM events WHERE day >= ?`,
        from
      ),
      q(
        `SELECT day,
                SUM(CASE WHEN name='page_view' THEN 1 ELSE 0 END) AS views,
                SUM(CASE WHEN name='cta_click' THEN 1 ELSE 0 END) AS clicks
         FROM events WHERE day >= ?
         GROUP BY day ORDER BY day ASC`,
        from
      ),
      q(
        `SELECT device, COUNT(*) AS views FROM events
         WHERE name='page_view' AND day >= ?
         GROUP BY device ORDER BY views DESC`,
        from
      ),
      q(
        `SELECT COALESCE(NULLIF(utm_source,''), 'direct') AS source,
                COALESCE(NULLIF(utm_medium,''), '')       AS medium,
                COUNT(*) AS views
         FROM events WHERE name='page_view' AND day >= ?
         GROUP BY source, medium ORDER BY views DESC LIMIT 8`,
        from
      ),
      q(
        `SELECT label, COUNT(*) AS clicks FROM events
         WHERE name='cta_click' AND day >= ?
         GROUP BY label ORDER BY clicks DESC`,
        from
      ),
      q(
        `SELECT label, COUNT(*) AS hits FROM events
         WHERE name='section_view' AND day >= ?
         GROUP BY label ORDER BY hits DESC`,
        from
      ),
      q(
        `SELECT value,
                COUNT(DISTINCT session) AS sessions
         FROM events WHERE name='scroll' AND day >= ? AND value IS NOT NULL
         GROUP BY value ORDER BY value ASC`,
        from
      ),
      q(
        `SELECT COUNT(*) AS exits, AVG(value) AS avgSec FROM events
         WHERE name='page_exit' AND day >= ? AND value > 0`,
        from
      ),
      q(
        `SELECT
           COUNT(DISTINCT CASE WHEN name='page_view'   THEN session END) AS step1,
           COUNT(DISTINCT CASE WHEN name='scroll' AND value >= 50 THEN session END) AS step2,
           COUNT(DISTINCT CASE WHEN name='section_view' AND label='Syarat utama' THEN session END) AS step3,
           COUNT(DISTINCT CASE WHEN name='cta_click'   THEN session END) AS step4
         FROM events WHERE day >= ?`,
        from
      ),
      q(
        `SELECT COALESCE(country,'??') AS country, COUNT(*) AS views FROM events
         WHERE name='page_view' AND day >= ?
         GROUP BY country ORDER BY views DESC LIMIT 6`,
        from
      ),
      q(
        `SELECT browser, COUNT(*) AS views FROM events
         WHERE name='page_view' AND day >= ?
         GROUP BY browser ORDER BY views DESC LIMIT 6`,
        from
      ),
    ]);

    const t = (totalsRes.results && totalsRes.results[0]) || {};
    const f = (funnelRes.results && funnelRes.results[0]) || {};

    const views = t.views || 0;
    const sessions = t.sessions || 0;
    const clicks = t.clicks || 0;
    const clickSessions = t.clickSessions || 0;
    const dwell = (dwellRes.results && dwellRes.results[0]) || {};

    return json({
      ok: true,
      range: { days: all ? "all" : days, from, to: wibDay(Date.now()), timezone: "WIB" },
      totals: {
        views,
        sessions,
        clicks,
        ctr: sessions ? +((clickSessions / sessions) * 100).toFixed(2) : 0,
        clicksPerView: views ? +((clicks / views) * 100).toFixed(2) : 0,
        avgDwell: dwell.avgSec ? Math.round(dwell.avgSec) : 0,
        exits: dwell.exits || 0,
      },
      daily: (dailyRes.results || []).map((r) => ({
        day: r.day,
        views: r.views || 0,
        clicks: r.clicks || 0,
      })),
      devices: (devicesRes.results || []).map((r) => ({ key: r.device || "unknown", value: r.views || 0 })),
      sources: (sourcesRes.results || []).map((r) => ({
        key: r.source || "direct",
        medium: r.medium || "",
        value: r.views || 0,
      })),
      ctas: (ctasRes.results || []).map((r) => ({ key: r.label || "Lainnya", value: r.clicks || 0 })),
      sections: (sectionsRes.results || []).map((r) => ({ key: r.label || "-", value: r.hits || 0 })),
      scroll: (scrollRes.results || []).map((r) => ({
        pct: r.value || 0,
        sessions: r.sessions || 0,
      })),
      countries: (countriesRes.results || []).map((r) => ({ key: r.country || "??", value: r.views || 0 })),
      browsers: (browsersRes.results || []).map((r) => ({ key: r.browser || "-", value: r.views || 0 })),
      funnel: [
        { key: "Buka halaman", value: f.step1 || 0 },
        { key: "Scroll 50%", value: f.step2 || 0 },
        { key: "Lihat syarat", value: f.step3 || 0 },
        { key: "Klik CTA", value: f.step4 || 0 },
      ],
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    // Tabel belum dibuat / query gagal.
    return json({
      ok: false,
      code: "query_failed",
      message: err && err.message ? err.message : String(err),
    });
  }
}
