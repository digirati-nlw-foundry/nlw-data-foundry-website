import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  access,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { cleanIiifOutput, migrateStore } from "../config/prepare-iiif.mjs";
import {
  onPreBuild,
  onPostBuild,
} from "../plugins/netlify-plugin-cache-iiif/index.js";

test("migration preserves legacy fallback and editorial metadata", () => {
  for (const strictSlugs of [false, true]) {
    const store = migrateStore({
      type: "iiif-remote",
      saveManifests: false,
      config: { foundry: { strictSlugs, resources: [{ id: "root" }] } },
    });
    assert.deepEqual(store.validation, {
      strict: true,
      requireSlugTemplate: strictSlugs,
    });
    assert.deepEqual(store.config.foundry, { resources: [{ id: "root" }] });
    assert.equal(store.saveManifests, false);
    assert.deepEqual(migrateStore(store), store);
  }
  assert.equal(
    migrateStore({ type: "iiif-remote" }).validation.requireSlugTemplate,
    false,
  );
  assert.equal(
    migrateStore({ type: "iiif-remote", slugTemplates: ["named"] }).validation
      .requireSlugTemplate,
    true,
  );
  assert.deepEqual(migrateStore({ type: "iiif-json" }), { type: "iiif-json" });
});

test("preparation removes restored output with no stores and retains request fixtures", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "foundry-prepare-"));
  try {
    for (const path of [
      ".iiif/build",
      ".iiif/dev/build",
      ".iiif/cache/_requests",
    ]) {
      await mkdir(join(cwd, path), { recursive: true });
      await writeFile(join(cwd, path, "old.json"), "{}");
    }
    await cleanIiifOutput(cwd);
    await assert.rejects(access(join(cwd, ".iiif/build/old.json")));
    await assert.rejects(access(join(cwd, ".iiif/dev/build/old.json")));
    await access(join(cwd, ".iiif/cache/_requests/old.json"));
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("Netlify restores and saves only reusable cache data", async () => {
  const paths = [];
  const utils = {
    cache: {
      restore: async (path) => {
        paths.push(["restore", path]);
        return false;
      },
      save: async (path) => {
        paths.push(["save", path]);
        return true;
      },
    },
  };
  // Avoid touching the real website's output in this plugin contract check.
  const cwd = await mkdtemp(join(tmpdir(), "foundry-cache-"));
  const previous = process.cwd();
  try {
    process.chdir(cwd);
    await onPreBuild({ utils });
    await onPostBuild({ utils });
    assert.deepEqual(paths, [
      ["restore", ".iiif/cache"],
      ["save", ".iiif/cache"],
    ]);
  } finally {
    process.chdir(previous);
    await rm(cwd, { recursive: true, force: true });
  }
});

test("config adapter migrates a mounted folder in memory", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "foundry-config-"));
  const previous = process.env.IIIF_CONFIG_DIR;
  const previousCwd = process.cwd();
  try {
    const directory = join(cwd, "iiif-config");
    await mkdir(join(directory, "stores/dataset"), { recursive: true });
    const file = join(directory, "stores/dataset/_store.json");
    const source = JSON.stringify({
      type: "iiif-remote",
      urls: [],
      config: { foundry: { strictSlugs: false, delivery: "hss" } },
    });
    await writeFile(file, source);
    process.env.IIIF_CONFIG_DIR = directory;
    process.chdir(cwd);
    const { default: config } = await import(
      `../config/iiif.mjs?test=${Date.now()}`
    );
    assert.deepEqual(config.stores.dataset.validation, {
      strict: true,
      requireSlugTemplate: false,
    });
    assert.equal(await readFile(file, "utf8"), source);
  } finally {
    process.chdir(previousCwd);
    if (previous === undefined) delete process.env.IIIF_CONFIG_DIR;
    else process.env.IIIF_CONFIG_DIR = previous;
    await rm(cwd, { recursive: true, force: true });
  }
});

test("folder updates restart Astro and unrelated changes do not", async () => {
  const { EventEmitter } = await import("node:events");
  const { watchIiifConfig } = await import("../config/iiif-watch.mjs");
  const watcher = new EventEmitter();
  watcher.add = () => {};
  const httpServer = new EventEmitter();
  let restarts = 0;
  watchIiifConfig("/mounted/iiif-config").configureServer({
    watcher,
    httpServer,
    restart: async () => {
      restarts++;
    },
    config: { logger: { error: assert.fail } },
  });
  watcher.emit("all", "change", "/unrelated/file");
  watcher.emit("all", "add", "/mounted/iiif-config/stores/new/_store.json");
  watcher.emit("all", "change", "/mounted/iiif-config/config.yml");
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(restarts, 1);
  httpServer.emit("close");
  assert.equal(watcher.listenerCount("all"), 0);
});
