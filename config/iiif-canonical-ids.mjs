import { join } from "node:path";
import { extract } from "iiif-hss";

// Listing IDs retain working aliases; membership IDs are canonical upstream IDs.
extract(
  {
    id: "foundry-canonical-ids",
    name: "Foundry canonical resource paths",
    types: ["Manifest", "Collection"],
    alwaysRun: true,
    collect: async (ids, { build, fileHandler }) => {
      await fileHandler.saveJson(
        join(build.buildDir, "meta/foundry-canonical-slugs.json"),
        Object.fromEntries(Object.entries(ids).map(([slug, id]) => [id, slug])),
      );
    },
  },
  async (resource) => ({ temp: resource.id }),
);
