# NS TRADE — site revamp

A restyle of every page on nst-vip.id using the NS TRADE design system
(`DESIGN.md`). Same pages, same layout order, same copy — new interface.

Plain HTML, CSS and vanilla JS. No framework, no build step, no third-party
requests except the embeds the original site already used (YouTube, the
Investing.com calendar).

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
| `nstrade-career.html` | Career |

File names match the live site, so the folder can replace the current one.
The live site also serves pages without `.html` (`/join`); keep that rewrite
rule on the server.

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
