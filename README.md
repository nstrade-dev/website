# NS TRADE — site revamp

A restyle of every page on nst-vip.id using the NS TRADE design system
(`DESIGN.md`). Same pages, same layout order, same copy — new interface.

Plain HTML, CSS and vanilla JS. No framework, no build step, no third-party
requests except the embeds the original site already used (YouTube, the
Investing.com calendar). The only server code is the Cloudflare Worker in
`functions/api/` (talent pool, Meta CAPI, campaign tracker), carried over
unchanged from the `nst-idn` repo.

## Preview

```bash
cd /root/projects/djodi/landing-page/nst-vip-revamp
python3 -m http.server 8472 --bind 127.0.0.1
```

From a laptop: `ssh -L 8472:127.0.0.1:8472 root@YOUR_VPS_IP`, then open
`http://localhost:8472`.

## Pages

| File | Page |
| --- | --- |
| `index.html` | Home |
| `join.html` | NS TRADE VIP |
| `kurikulum.html` | Kurikulum |
| `private-mentoring-nstrade.html` | Private Mentoring |
| `hypnotrade.html` | Hypnotrade |
| `dr-dhiraj.html` | Dr. Dhiraj Kelly Sawlani |
| `economic-calendar-nstrade.html` | Economic Calendar |
| `compound-calculator-nstrade.html` | Compound Calculator |
| `ketahanan.html` | Kalkulator Ketahanan Dana |
| `risk-calculator.html` | Kalkulator Risk Management |
| `trader-journey.html` | Tes Level Trader |
| `trader-poster.html` | Poster Trader |
| `track-record.html` | Track Record |
| `legalitas.html` | Legalitas |
| `help-center.html` | Help Center |
| `narko-profil.html` | Narko Santoso's Journey |
| `nstrade-career.html` | Career + talent pool apply form (served at `career.nst-vip.id`) |
| `talent-admin.html` | Talent pool admin (served at `career.nst-vip.id/admin`, not linked from the site) |

File names match the live site, so the folder can replace the current one.
The live site also serves pages without `.html` (`/join`); keep that rewrite
rule on the server.

## Talent pool

- **Career page:** open roles load from `GET /api/talent/jobs`; the cards in the
  HTML are the fallback. Every "Lamar" / "Kirim Profil" button opens one apply
  dialog that posts to `POST /api/talent/apply`. Script:
  `assets/js/pages/nstrade-career.js`.
- **Admin:** `talent-admin.html` + `assets/js/pages/talent-admin.js`. Manage
  roles, review candidates, status, tags, notes, resume download. Needs the
  `TALENT_ADMIN_KEY` secret.
- **Backend:** `functions/api/_talent.js`, database schema
  `readme/talent-pool.sql` (tables are created automatically), full setup in
  `readme/talent-pool-setup.md`.
- A local preview (`python3 -m http.server`) has no API, so the career page
  shows its static cards and sending the form fails. Use `npx wrangler dev`
  to run the API locally (copy `.dev.vars.example` to `.dev.vars`).

## Deploying

`wrangler.jsonc` is the same as in the `nst-idn` repo: Worker name `nst-idn`,
the same D1 database, the daily clean-up cron. **Running `wrangler deploy`
from this repo replaces the live nst-vip.id site** with this version. That is
the intended way to go live, but don't run it just to test. Files listed in
`.assetsignore` (functions, readme, tools, partials, docs) are never uploaded
as public assets.

### Domain

The Worker reads two settings from `"vars"` in `wrangler.jsonc`:
`MAIN_HOST` (main site; its www/bare twin redirects there) and `CAREER_HOST`
(career page at `/`, admin at `/admin`). Without them it uses
`www.nst-vip.id` and `career.nst-vip.id`. Add each host as a custom domain on
the Worker in Cloudflare.

## Editing

- Design rules: `DESIGN.md`. Shared styles: `assets/css/system.css`.
- Nav, footer and shared `<head>` live in `partials/`. After changing them, or
  after using a new icon, run `node tools/sync.mjs` (needs Node 18+).
- `node tools/sync.mjs --check` lints every page (missing icons, broken local
  links, emoji, third-party fonts).
- New page: copy `partials/page-template.html`.

## Not included on purpose

- Meta Pixel / Conversions API scripts (so previews don't send events to the
  live pixels). Buttons keep their `data-fbevent` attributes.
- `_audit/` (captures of the original site) is kept locally only and is not
  in the repository.
