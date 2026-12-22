import "./iiif-canonical-ids.mjs";
import { realpath } from "node:fs/promises";
import { resolveConfigSource } from "iiif-hss/library";
import { migrateStore } from "../scripts/prepare-iiif.mjs";
import { iiifConfigDirectory } from "./iiif-watch.mjs";

// The harness mounts this directory read-only. Apply legacy policy in memory.
const directory = iiifConfigDirectory();
if ((await realpath(directory)) !== (await realpath("./iiif-config"))) {
  throw new Error(
    "Mount IIIF_CONFIG_DIR at the website’s iiif-config path before starting Astro.",
  );
}
const { config } = await resolveConfigSource(undefined, process.cwd());
export default {
  ...config,
  run: [...new Set([...(config.run || []), "foundry-canonical-ids"])],
  stores: Object.fromEntries(
    Object.entries(config.stores).map(([id, store]) => [
      id,
      migrateStore(store),
    ]),
  ),
};
