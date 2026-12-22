import { rm } from "node:fs/promises";
import { join } from "node:path";

export const discoveryLimits = {
  maxResources: 10000,
  maxCollectionPages: 1000,
  maxChildren: 10000,
};

// Only generated website output is disposable; keep the request and resource caches.
export async function cleanIiifOutput(cwd) {
  await Promise.all(
    [".iiif/build", ".iiif/dev/build"].map((path) =>
      rm(join(cwd, path), { recursive: true, force: true }),
    ),
  );
}

export function migrateStore(store) {
  if (store.type !== "iiif-remote") return store;
  const foundry = store.config?.foundry;
  const hasTemplates = Boolean(
    (Array.isArray(store.slugTemplate)
      ? store.slugTemplate.length
      : store.slugTemplate) || store.slugTemplates?.length,
  );
  const migrated = {
    ...store,
    ...(store.run
      ? { run: [...new Set([...store.run, "foundry-canonical-ids"])] }
      : {}),
    validation: {
      strict: true,
      requireSlugTemplate: foundry?.strictSlugs ?? hasTemplates,
      ...store.validation,
    },
    discovery: { ...discoveryLimits, ...store.discovery },
  };
  if (foundry && Object.hasOwn(foundry, "strictSlugs")) {
    const { strictSlugs, ...editorial } = foundry;
    migrated.config = { ...store.config, foundry: editorial };
  }
  return migrated;
}
