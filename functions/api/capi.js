/**
 * Cloudflare Worker Entrypoint - Meta Conversions API (CAPI) & Static Asset Handler
 */

import { handleTrack, handleStats } from "./_campaign-tracker.js";
import { handleTalent, cleanupTalent } from "./_talent.js";

// Domains come from "vars" in wrangler.jsonc, so one codebase serves any site:
//   MAIN_HOST   — the main site host; the www/bare twin redirects here
//   CAREER_HOST — the career subdomain (career page at /, admin at /admin)
// Defaults keep nst-vip.id working when the vars are not set.
function hosts(env) {
  const main = String(env.MAIN_HOST || "www.nst-vip.id").toLowerCase();
  const bare = main.replace(/^www\./, "");
  const twin = main === bare ? `www.${bare}` : bare;
  return { main, twin, career: String(env.CAREER_HOST || `career.${bare}`).toLowerCase() };
}

// Halaman karier: alamat di subdomain → file di repo.
const CAREER_PAGES = { "/": "/nstrade-career", "/admin": "/talent-admin" };
// Alamat lama (di domain utama) → alamat baru di subdomain.
const CAREER_OLD_PATHS = {
  "/nstrade-career": "/",
  "/nstrade-career.html": "/",
  "/talent-admin": "/admin",
  "/talent-admin.html": "/admin",
};

/** Aturan alamat untuk subdomain karier. Mengembalikan Response, atau null bila tidak berlaku. */
function routeCareer(request, env, url, host) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;

  const { main, twin, career } = hosts(env);
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/$/, "") : url.pathname;
  const moved = Object.hasOwn(CAREER_OLD_PATHS, path) ? CAREER_OLD_PATHS[path] : null;

  if (host === main || host === twin) {
    // 302 (sementara) supaya mudah dibatalkan; browser tidak menyimpannya permanen.
    return moved ? Response.redirect(`https://${career}${moved}${url.search}`, 302) : null;
  }
  if (host !== career) return null;

  if (moved) return Response.redirect(`https://${career}${moved}${url.search}`, 302);
  if (Object.hasOwn(CAREER_PAGES, path)) {
    return env.ASSETS.fetch(new Request(new URL(CAREER_PAGES[path], url), request));
  }
  if (/^\/(api|assets)\//.test(path) || path === "/pixel-helper.js" || path === "/robots.txt") return null;

  // Halaman lain tetap milik website utama.
  return Response.redirect(`https://${main}${url.pathname}${url.search}`, 302);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    const host = (request.headers.get("host") || url.host).toLowerCase();
    const careerResponse = routeCareer(request, env, url, host);
    if (careerResponse) return careerResponse;

    // www/bare twin -> MAIN_HOST (works regardless of edge redirect rules).
    // Only applies to page requests (GET/HEAD), never to API calls.
    if (
      host === hosts(env).twin &&
      (request.method === "GET" || request.method === "HEAD") &&
      !url.pathname.startsWith("/api/")
    ) {
      return Response.redirect(
        `https://${hosts(env).main}${url.pathname}${url.search}`,
        301
      );
    }

    // Handle CAPI endpoint requests at /api/capi
    if (url.pathname === "/api/capi") {
      if (request.method === "OPTIONS") {
        return new Response(null, {
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type",
          },
        });
      }

      if (request.method === "POST") {
        return handleCapi(request, env);
      }

      return new Response("Method Not Allowed", { status: 405 });
    }

    // Campaign analytics — collector (POST /api/track) and dashboard feed (GET /api/stats).
    // Only used by funding-campaign.html and /funding-campaign-analytics.
    if (url.pathname === "/api/track") {
      return handleTrack(request, env, ctx);
    }

    if (url.pathname === "/api/stats") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method Not Allowed", { status: 405 });
      }
      return handleStats(request, env);
    }

    // Talent pool — public jobs/apply + admin dashboard.
    // Used by career.nst-vip.id and career.nst-vip.id/admin.
    if (url.pathname === "/api/talent" || url.pathname.startsWith("/api/talent/")) {
      return handleTalent(request, env, ctx, url);
    }

    // Serve static assets for all other routes
    if (env.ASSETS && typeof env.ASSETS.fetch === "function") {
      const assetRes = await env.ASSETS.fetch(request);

      // Versioned static assets are content-renamed; let browsers keep them for a year.
      // HTML documents keep default caching so deploys go live immediately.
      if (
        url.pathname.startsWith("/assets/") &&
        assetRes.status === 200 &&
        request.method === "GET"
      ) {
        const headers = new Headers(assetRes.headers);
        headers.set("Cache-Control", "public, max-age=31536000, immutable");
        return new Response(assetRes.body, {
          status: assetRes.status,
          statusText: assetRes.statusText,
          headers,
        });
      }

      return assetRes;
    }

    return new Response("Not Found", { status: 404 });
  },

  // Harian (lihat "triggers" di wrangler.jsonc): hapus data pelamar yang kedaluwarsa.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(cleanupTalent(env));
  },
};

async function handleCapi(request, env) {
  const pixelIdsRaw = env.META_PIXEL_IDS || env.META_PIXEL_ID || "YOUR_META_PIXEL_ID_HERE";
  const accessToken = env.META_CAPI_TOKEN || "YOUR_META_CAPI_ACCESS_TOKEN_HERE";
  const testEventCode = env.META_TEST_EVENT_CODE || "";

  if (!accessToken || accessToken === "YOUR_META_CAPI_ACCESS_TOKEN_HERE") {
    return new Response(
      JSON.stringify({ success: false, message: "CAPI Access Token not configured in Cloudflare environment variables." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  try {
    const body = await request.json();
    const eventName = body.eventName;
    const eventId = body.eventId;
    const sourceUrl = body.sourceUrl || request.headers.get("referer") || `https://${hosts(env).main}`;

    if (!eventName || !eventId) {
      return new Response(
        JSON.stringify({ success: false, message: "Missing eventName or eventId" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const clientIp = request.headers.get("cf-connecting-ip") || request.headers.get("x-real-ip") || "";
    const userAgent = request.headers.get("user-agent") || "";
    const pixelIds = pixelIdsRaw.split(",").map((id) => id.trim()).filter(Boolean);

    const eventData = {
      event_name: eventName,
      event_time: Math.floor(Date.now() / 1000),
      event_id: eventId,
      event_source_url: sourceUrl,
      action_source: "website",
      user_data: {
        client_ip_address: clientIp,
        client_user_agent: userAgent,
        fbp: body.fbp || null,
        fbc: body.fbc || null,
      },
    };

    if (body.customData && typeof body.customData === "object") {
      eventData.custom_data = body.customData;
    }

    const payload = {
      data: [eventData],
    };

    if (testEventCode) {
      payload.test_event_code = testEventCode;
    }

    const results = await Promise.all(
      pixelIds.map(async (pixelId) => {
        const metaUrl = `https://graph.facebook.com/v19.0/${pixelId}/events?access_token=${accessToken}`;
        const res = await fetch(metaUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        return { pixelId, status: res.status, data };
      })
    );

    return new Response(JSON.stringify({ success: true, results }), {
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch (error) {
    return new Response(
      JSON.stringify({ success: false, error: error.message }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
