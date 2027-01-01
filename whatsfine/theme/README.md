# The WhatsFine look for Mealie

Mealie's settings (`../brand/mealie.env`) reach its name, logo and accent colors.
This small Cloudflare Worker adds the rest: fonts, backgrounds, cards, the login
page and the home-screen icons. Mealie itself stays upstream's stock image.

- `public/wf/wf.css`: the stylesheet. `public/icons/`: icons that replace Mealie's.
- `src/index.js`: adds the stylesheet link to Mealie's pages. All else passes through.

**Publish** (after a change): `npx wrangler@4 deploy` in this folder, signed in to
the Inter Alia account. A merge publishes nothing.

**Test first**: run Mealie on port 9925, then
`npx wrangler@4 dev --var ORIGIN:http://localhost:9925`.

**After a Mealie upgrade**: look at the home, recipe and login pages, in light and dark.

**Turn off**: delete the `recipes.whatsfine.com/*` route from the Worker in
Cloudflare. Mealie's own look comes back at once.
