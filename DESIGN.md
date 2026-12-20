# NS TRADE — Design System

The rules every page follows. The code lives in `assets/css/system.css` and
`assets/js/site.js`; this file explains how to use it and what not to do.
`index.html` is the reference implementation and `partials/page-template.html`
is the starting point for a new page.

## 1. The idea

**A dark room with one source of light.** The page is near-black; the brand is a
curtain of blue light (the aurora) that rises behind the thing that matters.
Everything else is quiet: thin hairlines, light type, generous space.

Three consequences:

1. **Blue is the only brand colour.** Sapphire `--blue` → azure `--blue-2` → ice
   `--ice`. No gold, no purple, no second accent.
2. **Green, red and amber mean something or they are not used.** `--ok` = profit,
   safe, verified, live. `--bad` = loss, high risk, error. `--caution` = warning,
   news event, moderate risk. Never decoration.
3. **One light per moment.** The aurora appears in the hero and returns in the
   closing card. Sections in between get, at most, a soft `section__glow`.

## 2. Tokens

| Group | Tokens |
| --- | --- |
| Surfaces | `--bg #030509`, `--bg-2`, `--surface`, `--surface-2`, `--card-bg`, `--glass-bg` |
| Lines | `--line` (default hairline), `--line-2` (controls, emphasis), `--line-3` (hover) |
| Ink | `--ink` (headlines, values), `--ink-2` (body), `--ink-3` (labels, captions), `--ink-4` (disabled) |
| Brand | `--blue`, `--blue-2`, `--blue-3`, `--ice` |
| Meaning | `--ok`, `--bad`, `--caution` |
| Radius | `--r-sm 10`, `--r 14`, `--r-lg 22`, `--r-xl 28`; cards are 24, buttons 12 |
| Motion | `--ease`, `--ease-out` (entrances), `--ease-in-out` (loops) |
| Layout | `--container 1200px`, `--container-narrow 820px`, `--gutter`, `--nav-h` |

Never hard-code a colour that a token covers. Spacing is on a 4px grid.

## 3. Typography

- **Geist** for everything, **Geist Mono** for labels, numbers-as-data and codes.
  Both are self-hosted — no third-party font requests.
- Headlines are **light, large and tight**: weight 350, letter-spacing −0.035em.
  Never bold a headline.
- A headline has two halves: the statement in white, the turn in `.accent`
  (ice→azure gradient). One accent per headline.

| Class | Use |
| --- | --- |
| `.h1` / `.h1--sm` | page title (one per page). `--sm` on every page except home |
| `.h2` / `.h2--sm` | section title |
| `.h3`, `.h4` | card and sub-section titles (weight 500) |
| `.lead` | the paragraph under an h1 |
| `.body` | paragraphs, 17px, `--ink-2`; `<b>` turns white, never heavier than 500 |
| `.small`, `.fineprint` | captions; mono uppercase disclaimers under data |
| `.kicker` | mono uppercase label above a card title |
| `.eyebrow` | the pill above a section headline |

Body copy never exceeds ~65 characters per line (`max-width` in `ch`).
Numbers use `font-variant-numeric: tabular-nums` (`.num`).

## 4. Layout

- Every section: `<section class="section">` → `.container` → `.section__head`
  (eyebrow · h2 · body) → **one** component pattern.
- Alternate patterns down the page so it never reads as a wall of cards:
  bento → split → rows → timeline → cards → statement.
- Breakpoints: **1080** (nav collapses, 4-col → 2), **860** (two columns → one),
  **640** (phone), **380**. Design at 390, 820, 1440.
- Touch targets ≥ 44px. Primary button 48px, hero 54px, compact 40px.
- No horizontal scroll at any width. Tables scroll inside `.table-wrap`.

## 5. Components (all in `system.css`)

| Pattern | Classes | Notes |
| --- | --- | --- |
| Home hero | `.hero`, `.hero__light`, `.hero__copy`, `.hero__stage` | home only |
| Page hero | `.phero`, `.phero__light`, `.phero__copy` (`--left`), `.phero__grid` | light is a horizon at the base; `.phero--plain` for tools and documents |
| Button | `.btn` + `--primary` / `--ghost` / `--glass`, `--sm` / `--lg` / `--block` | one primary per view |
| Link | `.more` (card link with arrow), `.link` (inline) | |
| Labels | `.eyebrow` (`--live`), `.kicker`, `.pill` (`--blue/ok/bad/caution`), `.tag`, `.status` | |
| Icon tile | `.tile` (`--lg`, `--solid`) | the only container for an icon |
| Card | `.card` + `.card__body`, `.card__desc`; `--glow`, `--hi`; `data-live` | `.viz` = illustration area |
| Grids | `.grid` `--2/3/4`, `.bento` + `.span-3/4/6`, `.split` | |
| Stat band | `.stats` > `.stat` (`__num`, `__label`) | set `--cols` |
| Lists | `.checklist` (`--ok`, `--x`), `.rows` > `.row` | |
| Timeline | `.timeline[data-timeline]` > `.stage`; `--alt` = centred | line fills on scroll |
| Sticky stack | `[data-stack]` `.how__grid` `.rail` `.stack` `.pcard` | for 3–5 step explanations |
| Statement | `.quote` + `[data-words]`; `.pull` for inline quotes | |
| Media | `.frame` (+ `.ratio-*`, `.photo`) | every photo/screenshot/video sits in a frame |
| People | `.person`; `.testi` | |
| Pricing | `.plans` > `.plan` (`--hi`) | one highlighted plan at most |
| Accordion | `[data-accordion]` > `.qa` | `data-accordion="multi"` to allow several open |
| Tabs / carousel | `[data-tabs]`, `[data-carousel]` | |
| Notes | `.callout` (`--ok/caution/bad`), `.fineprint` | |
| Table / prose | `.table-wrap` > `.table`; `.prose` | |
| Closing | `.closing` > `.closing__card` | every page ends with it |
| Tools | `.tool`, `.panel` (`--result`), `.fields`, `.field`, `.input`, `.select`, `.affix`, `.seg`, `.range`, `.option`, `.readout`, `.kv`, `.meter`, `.bar` | calculators, quizzes |
| Mobile dock | `.dock[data-dock]` | one primary action on phones |

If a page needs something new, build it in `assets/css/pages/<page>.css` from
the same tokens. Promote it to `system.css` only when a second page needs it.

## 6. Icons

- **Lucide only**, drawn at 1.5px stroke on a 24px grid, via the inline sprite:
  `<svg class="ico" aria-hidden="true"><use href="#i-NAME"/></svg>`.
- Sizes step by 4: 16 (`.ico--sm`), 20 (default), 24 (`.ico--lg`).
- **No emoji, anywhere.** They break the optical system and render differently
  per device.
- An icon either sits in a `.tile` or directly beside text. Never float one alone.
- Find names with `node tools/sync.mjs --icons <word>`; the sprite is built per
  page from whatever the page references.

## 7. Motion

Motion explains or orients; it never just decorates.

1. **Entrance** — hero elements use `.hero-rise` with `--d` staggered by 80ms.
   Everything below uses `data-reveal` (24px rise, 1s, `--ease-out`), staggered
   by 80ms between siblings, max 4 steps.
2. **Scroll-linked** — progress that belongs to reading: timeline fill, sticky
   stack, word-by-word statement, nav progress line. All run through the single
   rAF loop in `site.js` (`NST.onFrame`).
3. **Explanation graphics** — a `.viz` inside a `data-live` card shows *how the
   thing works* in a 6–8 second loop (sequence: appear → resolve → hold → reset).
   Rules: built from CSS/SVG/canvas, no video or GIF; only animates while the
   card is on screen (`.is-live`); uses the same tokens; one idea per graphic;
   any labels inside are real terms from the page, never new marketing copy.
4. **Feedback** — hover/focus transitions 250–400ms; results in tools tween
   with `NST.tween`.
5. **Reduced motion** — everything must be readable with animation off. The
   system already disables loops and reveals; a canvas must draw one still frame.

Animate only `transform`, `opacity`, `filter` (and stroke-dashoffset in SVG).

## 8. Copy & content

- Language is Indonesian (`<html lang="id">`). Copy is taken verbatim from the
  live site; design changes never rewrite it.
- Risk language stays visible wherever performance is mentioned
  (`.fineprint` or `.callout--caution`).
- Photos: real people only, in a `.frame`, with a meaningful `alt`.
- External links open in a new tab with `rel="noopener"` and an up-right arrow.

## 9. Accessibility

- One `<h1>`; headings in order; every section labelled (`aria-labelledby`).
- `<main id="main">` + skip link (comes with the nav partial).
- Visible focus ring everywhere; all controls are real `<button>`/`<a>`/`<input>`.
- Decorative graphics get `aria-hidden="true"`.
- Text contrast: body `--ink-2` on `--bg` ≥ 9:1; never put `--ink-4` on text
  people must read.

## 10. Files & workflow

```
index.html, *.html            pages (plain HTML — no build needed to run)
assets/css/system.css         the design system
assets/css/pages/<page>.css   page-only styles
assets/css/pages/tools-shared.css   extra tool controls shared by the four calculators
assets/css|js/pages/trader-poster-studio.*   the poster studio, used by two pages
assets/js/aurora.js           the light (WebGL, with CSS fallback)
assets/js/site.js             shared interactions (data-attributes)
assets/js/pages/<page>.js     page-only logic (calculators, quizzes)
assets/img, assets/fonts      media, self-hosted fonts (fonts/poster = typefaces drawn inside the
                              downloadable poster artwork only, never used for page UI)
partials/                     head, nav, footer, scripts, page-template
tools/sync.mjs                copies partials + builds each page's icon sprite
_audit/                       captures of the original site (reference only)
```

**New page:** copy `partials/page-template.html` to `<name>.html`, write the
content, then run `node tools/sync.mjs <name>.html`.
**Changed the nav/footer or used a new icon:** `node tools/sync.mjs`.
**Before shipping:** `node tools/sync.mjs --check` must print `all good`.

## 11. Checklist for any new page

- [ ] Starts with `.phero` (or `.hero` on home) and ends with `.closing`
- [ ] One `.btn--primary` per view; headline uses exactly one `.accent`
- [ ] No emoji, no new colours, no bold headlines, no third-party requests
- [ ] Each section uses one pattern, and neighbours use different patterns
- [ ] Explanation graphics follow §7.3 and pause off-screen
- [ ] Works at 390 / 820 / 1440 with no horizontal scroll
- [ ] Reads correctly with reduced motion and without JavaScript
- [ ] `node tools/sync.mjs --check` is clean
