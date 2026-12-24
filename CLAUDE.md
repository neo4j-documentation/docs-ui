# Guidance for Claude in docs-ui

This repo builds the UI bundle for the Neo4j documentation site, used by Antora:
Handlebars layouts, partials and helpers, plus CSS and JavaScript, all under `src/`.
The repo is public, so keep internal URLs, credentials and private details out of
commits and pull requests.

## Before you start: which branch?

Ask the user which branch the work belongs on. Don't assume it from the checkout.

- `docs-restructure`: the documentation restructure project. The header, tabs and
  nav are substantially different from `master`, so work based on `master` may not
  carry over.
- `master`: the default branch, for work outside that project.

Create a feature branch from that branch and open a pull request against it. Don't
commit to either branch directly unless the user asks you to.

## Build and check

Use a Node.js version allowed by `engines` in `package.json` (`.nvmrc` has the one
CI publishes with). Install with `npm i`.

| Command | What it does |
|---|---|
| `npm start` | Preview server with live reload at http://localhost:5252 |
| `npx gulp preview:build` | Builds the preview pages into `public/` |
| `npm run lint` | CSS and JavaScript lint, as run by CI |
| `npx gulp bundle` | Builds `build/ui-bundle.zip`. Deletes `build/` and `public/` first |

There is no `verify:preview` script here (other Neo4j docs repos have one).

Before opening a pull request, run `npm run lint` and `npx gulp bundle`, check
visual changes in a browser (see the next section), then wait for the PR checks and report the result.

- The preview renders the pages in `preview-src/`, with sample data from
  `preview-src/ui-model.yml`. To check something it doesn't cover, add a temporary
  page there.
- The preview is not identical to the bundle. The bundle minifies the CSS and
  processes custom properties differently (see `gulp.d/tasks/build.js`).
- Check visual changes in both light and dark mode, and at wide, medium and phone
  widths.
- The pre-commit hook runs lint with `--fix`, so it can change files as you commit.

## Changes must work on pages that are already built

Layouts and partials are baked into each page when a docset is built. CSS and
JavaScript are shared, so new assets are applied to old HTML until that docset is
rebuilt, and rebuilding all the docs is not a practical way to roll out a change.

- Before changing markup, or CSS or JavaScript that depends on new markup, check
  how an already-built page will look and behave with the new assets.
- For header changes, update `src/js/00-header.js` as well as the partials. It
  brings the baked header up to date at runtime.

## Give the user a preview to verify

For any change that affects what readers see or do, build pages from real docs
content, serve them, and give the user a link to click. The pages in
`preview-src/` are samples, so don't rely on them alone.

1. In this repo, run `npx gulp bundle`.
2. Pick a docs content repo with pages the change affects, such as
   `neo4j/docs-getting-started` or `neo4j/docs-cypher`. Ask the user where their
   clone is, or ask before cloning one.
3. From that repo, build with the local bundle, writing the output to a new
   temporary directory so that its checkout isn't changed:

   ```
   npx antora preview.yml --ui-bundle-url=<docs-ui>/build/ui-bundle.zip --to-dir=<tmp>/site
   ```

4. Serve the output in the background and leave it running:

   ```
   python3 -I -m http.server 8099 --bind 127.0.0.1 --directory <tmp>/site
   ```

5. Check that the page loads, then give the user the full link to each page worth
   looking at, such as
   `http://127.0.0.1:8099/getting-started/whats-neo4j/`, and say what to look for.

A single-docset build can't show everything: links to other docsets and tabs
don't resolve, and the nav isn't combined with other docsets. To check how
already-built pages cope with a change, keep a build made before it and replace
only its `assets/` CSS and JavaScript with the new ones.

## Where things are

- CSS: `src/css/`, imported by `site.css`. A new file has no effect until it is
  imported there. Header and tab styles are mostly in `header.css`.
- JavaScript: `src/js/`, imported by `site.js`. Some imports are deliberately
  commented out, and import order matters (`00-header.js` must run before the
  scripts that read the tabs).
- Header tabs: the list is in `src/helpers/tabs.js`. Pages match on the tab `id`,
  so keep ids stable. Changing a tab's path also needs matching changes outside
  this repo (the docs home pages and redirects), so tell the user.
- Left nav: rendered at build time, then replaced at runtime by
  `src/js/09-nav-fetch.js`. Parts of it mirror `src/helpers/nav-aggregate.js` and
  the `nav-tree` partial, so a change to one may be needed in the others.
- Footer links and trademarks: `src/fragments/`, fetched at runtime.
- Helpers: Antora loads each file in `src/helpers/` on its own, so one helper
  cannot `require` another.

## Colours and styles: use Needle design tokens

The Neo4j design system, Needle, is the `@neo4j-ndl/base` package. `site.css`
imports its tokens from `node_modules/@neo4j-ndl/base/lib/tokens/css/tokens.css`.
Where possible, take colours and other style values from there rather than writing
them by hand. In order of preference:

1. A variable already in `src/css/vars.css` that means what you need, such as
   `--body-font-color` or `--default-border-color`.
2. A semantic theme token, such as `--theme-light-color-neutral-text-default`,
   paired with its `--theme-dark-*` counterpart in `light-dark()`.
3. A palette token, such as `--palette-baltic-50`, when no theme token fits.
4. A literal value only when Needle has nothing suitable. Say so to the user.

The same applies to spacing (`--space-*`), corner radius (`--border-radius-*`) and
other values the tokens cover.

- Look the token up in `tokens.css`. Don't guess a name: a `var()` that names a
  missing token fails silently.
- Only the tokens are imported, not Needle's component CSS, so don't rely on
  Needle's class names to style anything.
- Older CSS has some hard-coded values. Don't rewrite them unless asked.

## Theming

- Colour variables are in `src/css/vars.css`, declared once with
  `light-dark(light, dark)`. Use `var(--name)` where you need the colour.
- `light-dark()` works for colours only, not lengths.
- Theme switching is in `src/js/00-theme.js`.
- The chatbot widget renders late and in stages, so theming it needs a
  `MutationObserver` that stays connected, not a one-off pass on load.

## Releases

Pushing a `v*` tag publishes a new bundle as `ui-bundle-latest.zip`. Merging to
`master` also publishes from CI, and merging to `docs-restructure` publishes
`ui-bundle-docs-restructure.zip`. Treat merges, version bumps and tags as
releases: only do them when the user asks.
