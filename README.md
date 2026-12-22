# NLW Data Foundry Website

Astro site for the NLW Data Foundry experience.

## Commands

All commands run from the repository root.

| Command | Action |
| :------ | :----- |
| `pnpm install` | Install dependencies |
| `pnpm dev` | Start the Astro development server for layout and content work |
| `pnpm build:site` | Build the Astro site into `dist/` without generating the Pagefind index |
| `pnpm build` | Build the site and generate the production search index in `dist/pagefind` |
| `pnpm preview` | Build the site, generate the Pagefind index, and serve the built output locally on Pagefind's preview server |
| `pnpm astro -- --help` | Show Astro CLI help |

## Local Search Workflow

Search works locally in two ways:

1. Run `pnpm preview` on its own to serve the built site with the generated Pagefind index.
2. Run `pnpm dev` and `pnpm preview` together to test search inside the dev site. The dev server proxies `/pagefind/*` requests to the preview server.

To test search in the dev site, use two terminals:

```sh
# Terminal 1
pnpm dev

# Terminal 2
pnpm preview
```

By default `pnpm preview` serves the Pagefind-backed build at `http://localhost:1414`, and `pnpm dev` proxies `/pagefind/*` there.

If you only need to verify the generated assets, run:

```sh
pnpm build
```

Then confirm that `dist/pagefind/pagefind.js` exists.

If you need a different preview origin for the proxy, set `PAGEFIND_DEV_SERVER_URL` before starting `pnpm dev`.


## IIIF publication policy

### Dataset stores

Keep the existing `iiif-config/stores/<dataset-id>/_store.json` files.
By default, an `iiif-remote` store publishes a bilingual browser at
`/{locale}/iiif/stores/<dataset-id>/`. Only its ID and source URLs are
needed at build time. Visitors load the collection directly and request
manifest previews as cards come into view. Remote providers must allow
cross-origin JSON requests. If a request fails the visitor can retry or
open the original resource. Remote items have no local HSS metadata URLs.

### Exhibitions and authored resources

HSS continues to generate local resources for `iiif-json` stores. To include
a curated remote source in HSS as well, set `config.foundry.delivery` to
`"hss"` in its store. This opts that store into build-time fetching.

An exhibition can link to a generated HSS collection by setting
`iiifStore: my-store-id` in its frontmatter. The build checks that this
store exists in the HSS output. Existing `manifestUrl` links still work.

HSS loads the filtered config explicitly because inline configuration
merges stores with the original folder. Reserve the top-level `scripts/`
directory for HSS plugins. Put website utilities in `config/` and tests
in `tests/` so HSS does not execute them during extraction.

The unpatched HSS preview `77641de` keeps its native defaults. This website opts
into public-only fetching for both builds and remote reader fallbacks. Foundry's
own local harness prepares fixture request caches separately.

`config/iiif.mjs` loads the folder configuration and translates legacy
`config.foundry.strictSlugs` into generic validation settings in memory. Mounted
configuration stays read-only, existing explicit policies take precedence, and
legacy fallback slug rules remain available. New admin saves write these settings
directly. Folder changes restart Astro to refresh the store configuration.
`IIIF_CONFIG_DIR`, when set, points to an `iiif-config` directory mounted at the
website's normal `iiif-config` path (a symlink is fine). The Docker harness
already creates this mount.

The website extraction `foundry-canonical-ids` emits a small canonical-ID-to-slug
map for child navigation. This preserves working fetch aliases and rewritten
collection URLs while resolving canonical membership without upstream requests.

On startup the website removes only `.iiif/build` and `.iiif/dev/build`. Netlify
restores/saves `.iiif/cache` only; old broad `.iiif` cache entries are ignored.
Request fixtures survive cleanup, but stale pages cannot reuse old metadata after
the final store is removed. The first deployment may need to repopulate its cache.

Run `pnpm test:iiif` for policy, cache and navigation checks. `pnpm verify:iiif`
creates a temporary website checkout with fixture URLs and runs two real Astro
builds to verify publication followed by last-store removal. It does not modify
source stores, replace local output or publish anything.
