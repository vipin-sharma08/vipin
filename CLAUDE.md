# CLAUDE.md: Vipin Sharma personal site

Read BRIEF.md and CONTENT.md before any change. reference/04-sky-index.html (the Sky page, `/`) and reference/05-city.html (`/city`) are the visual source of truth. reference/01 to 03 are history.

## Stack
- Next.js 15 (App Router), React 19, TypeScript, deployed on Vercel
- Plain CSS: tokens as custom properties in `app/globals.css`, CSS modules per component. No Tailwind, no CSS-in-JS, no UI kits
- Sky page (`lib/sky.ts`): ascii-sky in the top band (MIT, vendored in `lib/ascii-sky`, assets in `public/ascii-sky`; local changes: drawing at 30 fps with physics still at 1/60 s; it keeps native DPR up to 3, because a 2x cap made the glyphs blurry on phones); `?sky=dots` swaps in the LED dot-sky shader. 2D canvas for the orb
- Footer: made exactly the way the header sky is made. `lib/footer-art.ts` works out the scene one cell at a time: 2 to 4 mountain ridge layers, far to near, smooth value-noise silhouettes with flat fills and no outlines, plus the fractional coverage of the ridgeline crossing each cell, snow, mist and a texture value. `lib/footer.ts` turns that into the header's mosaic: one coloured tile per cell (6 x 9.75 CSS px) with the hairline gap grid, and a bold monospace glyph from `.:+*ox%#@` tinted a touch lighter or darker than its tile. Tiles carry the picture, glyphs the texture, and nothing else does: no per-cell picture detail. A plain 2D canvas, ~12 fps, only while on screen, driven by the sky engine's loop
- Footer rules: strong aerial perspective (the farther the layer, the closer its tile is to the page colour). Day pale blue-grey far to slate near; night its own ramp, not a tint, everything in navy with the nearest layer only just above the page and the header's stars above the range; monsoon the day palette, greyer. Snow only on the farthest, highest range, a few lighter tiles at the crests. Glyph caps: far `.` `:`, mid up to `+`, nearest up to `o`, never `%#@`. Sub-cell coverage on the ridgelines, so no stair-steps. Mist between layers as dithered `.` and `:` with a slow sideways drift, off when motion is reduced, never a solid stripe
- Footer variants on `?foot=a|b|c|d|sky`: a is 3 ridges with no snow, b is 4 ridges with a snow range at the back (the default), c is one far ridge in glyphs only plus one near ridge, d is the garland setting after unvalley.me: a row of separate peaks rather than layered ridges, each with a lit left face and a shadowed right face, a snow cap on the tall ones at the back, a base that dissolves into the page and ends that taper away; built the way his page is built: no tile anywhere, only coloured text on the page, the silhouette of every mass struck with `\ / | _ -` one glyph per column and never punched through, and the ramp up to `#` filling what is inside; its own colour (five stops per band in two families, cool rock and warm stone, plus snow and two accent flecks); each peak stands on its own ground so the feet never form one bar; drawn by hand rather than stamped: a shoulder summit folded into every silhouette and its own ruggedness, so no two profiles match, open patches through the upper body with the core at the foot left solid, and the odd stray slash a row or two outside the mass; 5.02 x 8.11 cell at bold 8.33px, no grid, in a centred 1040px block above the copyright, sky is a second ascii-sky in the footer
- Footer layout mirrors the header: the range fades into the page at the top and at the bottom (CSS gradients, like the header's foot) and the nearest ridge runs off the bottom edge; copyright above it; 200 to 260px tall, 160px on phones, which fit the screen width
- Footer, tried and rejected: realistic 3D (trees too small), toon 3D meadow (childish), flat vector illustration, pixel art in three.js with houses and paths (did not match the header), loose ASCII glyphs without tiles (glyph soup), forest at tile size (noise), painted peaks sampled one art pixel per cell (ridgelines read as Minecraft stair-steps)
- `/city` is a self-contained static file, `public/city.html`
- Fonts from the `geist` package via next/font: Geist Serif, Geist. `/city` uses the same files from `public/fonts`. Self-hosted, no Google Fonts requests
- Dev only: Playwright for screenshots

## Rendering rules
- `renderer.setPixelRatio(Math.min(devicePixelRatio, 2))`; size from a ResizeObserver on the canvas container.
- Dot cells = CSS px x dpr, rounded to whole device pixels, so dots stay round and crisp at every zoom
- `outputColorSpace = SRGBColorSpace`, `toneMapping = NoToneMapping`: a hex in the shader must match the same hex in CSS
- One loop: `renderer.setAnimationLoop`. All motion uses dt (clamped to 1/20 s). Damp with `1 - Math.exp(-k * dt)`, never fixed per-frame steps
- No GPU readbacks. Work out the screen brightness under each word on the CPU with the same ramp maths as the shader
- Text stays HTML over the canvas (crisp, selectable, accessible). Only the billboard word is drawn as dots, via a CanvasTexture mask that is updated only when it changes
- Pause when the tab is hidden. `prefers-reduced-motion`: one static frame, no drift, no ripples
- No WebGPU or WebGL: CSS gradient built from the ramp; every note still opens.

## Design rules
- Less is better. Every element earns its place
- Contrast: note text WCAG AA; the big words at least 3:1 against the dots under them, at all times of day
- Two easings only: `--ease: cubic-bezier(.2,.8,.2,1)` and `--ease-sheet: cubic-bezier(.2,.9,.2,1)`
- In the DOM, animate only transform and opacity
- Day/night follows the hour in Bengaluru (IST), not the visitor's OS theme
- When a note is open, the screen calms down: no motion behind text being read
- Copy comes only from `content.ts` (built from CONTENT.md). Never invent copy; a missing link shows "soon"
- No em dashes anywhere, in copy, UI, comments or commit messages. Use commas, colons or periods

## Never
Fish, foliage, rusty or dull metal, a dark page in daytime, rainbow palettes, section-title banners, Lorem ipsum, stock icons other than the brand marks.

## Loop for every visual change
1. Make the change
2. `npm run shots`: Playwright at 1440x900 @1x, 1280x800 @2x, 390x844 @3x, day and `?theme=night`, ASCII and `?sky=dots`, plus the Work page, the footer in day/night/monsoon, and `/city`. `npm run shots:foot` puts the three footer variants side by side, one comparison PNG per theme and size
3. Look at the PNGs yourself and fix what's off before showing me
4. Show me the shots with a 3-bullet summary: what changed, what's still off, next step

## Done means
- Matches the reference/01 screenshots, or every difference is deliberate and listed
- Steady 60fps at 390px on a mid-range phone (check the DevTools Performance panel with 4x CPU throttle)
- Lighthouse mobile: Performance 90+, Accessibility 100
- Keyboard: Tab through the words, Enter opens, Esc closes, focus goes back to the word
- Zero console errors or warnings
- OG image and meta tags set; favicon from the dot motif
- `CHANGELOG.md`: one line per change

## How to talk to me
Short bullets, no essays. Ask before adding a dependency or a new feature. If you're stuck for more than one try, say so and give options.
