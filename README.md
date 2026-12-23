# SONIL · 손일 — Website

Static website for **SONIL (손일)**, an early-stage first-person (POV) video collection team based in Seoul, South Korea.

- Live: https://robinzx-spec.github.io/sonil/
- Contact: limuijin12@gmail.com
- Hosting: GitHub Pages (branch `main`, root `/`), free plan.

## Structure

- `index.html` — single-page site (Korean / English toggle, no build step)
- `styles.css` — design tokens & responsive layout
- `app.js` — KO/EN switch, mailto templates, mobile menu, copy-email, FAQ accordion
- `assets/` — optimized WebP images (AI-generated illustrative previews) and favicon
- `qa/` — final QA captures of the live site

## Editing

Language content is written inline in `index.html` using paired
`<span class="t-ko">…</span><span class="t-en">…</span>` elements.
The default language follows the browser (`ko` for Korean browsers, otherwise `en`),
can be switched with the header toggle, and can be forced with `?lang=ko` or `?lang=en`.

## Deploy

Push to `main`. GitHub Pages serves the repository root directly.
