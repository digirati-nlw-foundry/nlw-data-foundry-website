import assert from "node:assert/strict";
import {
  access,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { build, defaultBuiltIns } from "iiif-hss/library";

// Uses only injected fixture data, then exercises the real guarded Astro build.
const temporary = await mkdtemp(join(tmpdir(), "foundry-website-contract-"));
const cwd = join(temporary, "site");
const output = (path) => join(cwd, path);
const directory = output("iiif-config");
const root = "https://foundry-contract.example/collection/root";
const child = "https://foundry-contract.example/manifest/child";
const alias = "https://foundry-contract.example/alias";
const documents = {
  [root]: {
    id: root,
    type: "Collection",
    label: { en: ["Contract collection"] },
    items: [
      { id: alias, type: "Manifest" },
      { id: child, type: "Manifest" },
    ],
  },
  [alias]: {
    id: child,
    type: "Manifest",
    label: { en: ["Contract manifest"] },
    items: [],
  },
};
documents[child] = documents[alias];
const store = {
  type: "iiif-remote",
  urls: [root],
  saveManifests: false,
  config: { foundry: { strictSlugs: false, delivery: "hss" } },
};
const run = [
  "extract-runtime-hints",
  "extract-label-string",
  "extract-remote-source",
  "extract-slug-source",
];
async function astroBuild() {
  await new Promise((resolve, reject) => {
    const process_ = spawn(
      process.execPath,
      ["node_modules/astro/astro.js", "build"],
      {
        stdio: "inherit",
        cwd,
        env: {
          ...process.env,
          FOUNDRY_LOCAL_DEV: "1",
          IIIF_CONFIG_DIR: directory,
          IIIF_URL: "https://preview.example/iiif",
        },
      },
    );
    process_.on("error", reject);
    process_.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`Astro exited ${code}`)),
    );
  });
}
try {
  await mkdir(cwd);
  await Promise.all(
    [
      "src",
      "public",
      "config",
      "astro.config.mjs",
      "package.json",
      "tsconfig.json",
    ].map((path) => cp(path, output(path), { recursive: true })),
  );
  await symlink(
    join(process.cwd(), "node_modules"),
    output("node_modules"),
    "dir",
  );
  await mkdir(join(directory, "stores/contract"), { recursive: true });
  await writeFile(join(directory, "config.yml"), JSON.stringify({ run }));
  await writeFile(
    join(directory, "stores/contract/_store.json"),
    JSON.stringify(store),
  );
  await mkdir(join(directory, "stores/live"));
  await writeFile(
    join(directory, "stores/live/_store.json"),
    JSON.stringify({
      type: "iiif-remote",
      urls: ["https://unreachable.invalid/live"],
    }),
  );
  await build(
    {
      cwd,
      cache: true,
      networkCache: true,
      prefetch: false,
      extract: false,
      enrich: false,
      emit: false,
      ui: false,
      scripts: "./iiif-config/scripts",
    },
    defaultBuiltIns,
    {
      customConfig: { run, stores: { contract: store } },
      fetch: async (input) => {
        const url = input instanceof Request ? input.url : String(input);
        assert.ok(documents[url], `Unexpected fetch: ${url}`);
        return new Response(JSON.stringify(documents[url]), {
          headers: { "content-type": "application/json" },
        });
      },
    },
  );
  const exhibition = output("src/content/exhibitions/curated.mdx");
  await mkdir(output("src/content/exhibitions"), { recursive: true });
  await writeFile(
    exhibition,
    `---
title: { en: Exhibition, cy: Arddangosfa }
summary: { en: Summary, cy: Crynodeb }
theme: { en: Theme, cy: Thema }
iiifStore: contract
---
`,
  );
  await astroBuild();
  for (const locale of ["en", "cy"]) {
    const curated = await readFile(
      output(`dist/${locale}/exhibitions/curated/index.html`),
      "utf8",
    );
    assert.ok(curated.includes(`/${locale}/iiif/stores/contract/`));
    const html = await readFile(
      output(`dist/${locale}/iiif/stores/live/index.html`),
      "utf8",
    );
    assert.match(html, /https:\/\/unreachable.invalid\/live/);
  }
  const resources = JSON.parse(
    await readFile(output(".iiif/build/meta/resources.json"), "utf8"),
  );
  const canonicalSlugs = JSON.parse(
    await readFile(
      output(".iiif/build/meta/foundry-canonical-slugs.json"),
      "utf8",
    ),
  );
  const manifest = resources[canonicalSlugs[child]];
  const collection = resources[canonicalSlugs[root]];
  assert.ok(manifest && collection);
  const meta = JSON.parse(
    await readFile(
      output(`.iiif/build/${collection["hss:slug"]}/meta.json`),
      "utf8",
    ),
  );
  assert.deepEqual(meta["hss:runtime"].children, [child]);
  const page = output(
    `dist/en/iiif/resources/${manifest["hss:slug"]}/index.html`,
  );
  await access(page);
  const collectionPage = await readFile(
    output(`dist/en/iiif/resources/${collection["hss:slug"]}/index.html`),
    "utf8",
  );
  assert.ok(
    collectionPage.includes(`/en/iiif/resources/${manifest["hss:slug"]}`),
  );
  await assert.rejects(
    access(output(`dist/iiif/${manifest["hss:slug"]}/manifest.json`)),
  );
  await writeFile(
    exhibition,
    (await readFile(exhibition, "utf8")).replace("iiifStore: contract\n", ""),
  );
  await rm(join(directory, "stores"), { recursive: true });
  await astroBuild();
  await assert.rejects(access(page));
  await assert.rejects(access(output("dist/en/iiif/stores/live/index.html")));
  assert.doesNotMatch(
    await readFile(output("dist/en/exhibitions/curated/index.html"), "utf8"),
    /iiif\/stores\/contract/,
  );
  await assert.rejects(access(output(".iiif/build/meta/resources.json")));
  await assert.rejects(access(output("dist/iiif")));
  await access(output(".iiif/cache/_requests"));
  console.log(
    "Website contract passed: cached fixtures, canonical children, metadata-only pages and last-store removal.",
  );
} finally {
  await rm(temporary, { recursive: true, force: true });
}
