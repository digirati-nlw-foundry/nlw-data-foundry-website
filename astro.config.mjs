// @ts-check

import { spawnSync } from "node:child_process";
import mdx from "@astrojs/mdx";
import netlify from "@astrojs/netlify";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";
import icon from "astro-icon";
import iiif from "iiif-hss/astro";
import { fetchPublicResource } from "iiif-hss/library";
import { cleanIiifOutput } from "./config/prepare-iiif.mjs";

import { remoteStores } from "./config/iiif.mjs";
import { iiifConfigDirectory, watchIiifConfig } from "./config/iiif-watch.mjs";

import { contentDirectory } from "./config/content.mjs";

await cleanIiifOutput(process.cwd());

const revision = process.env.COMMIT_REF || process.env.LOCAL_WEBSITE_TEMPLATE_COMMIT ||
  spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).stdout?.trim() || "";

const pagefindDevServerUrl =
  process.env.PAGEFIND_DEV_SERVER_URL || "http://127.0.0.1:1414";

// https://astro.build/config
export default defineConfig({
  server: {
    allowedHosts: ["website.localhost"],
  },
  integrations: [
    react(),
    mdx({ gfm: true }),
    iiif({
      fetch: fetchPublicResource,
      // Inline config would merge the remote stores back in from disk.
      configFile: "./config/iiif.mjs",
      serverUrl: process.env.IIIF_URL || (process.env.DEPLOY_PRIME_URL ? `${process.env.DEPLOY_PRIME_URL}/iiif` : undefined),
    }),
    icon(),
  ],

  adapter: process.env.FOUNDRY_LOCAL_DEV === "1" ? undefined : netlify(),

  vite: {
    define: { __REMOTE_STORES__: JSON.stringify(remoteStores), "import.meta.env.PUBLIC_BUILD_COMMIT": JSON.stringify(/^[a-f0-9]{7,64}$/i.test(revision) ? revision : "") },
    plugins: [tailwindcss(), watchIiifConfig(iiifConfigDirectory())],
    server: {
      fs: {
        allow: [process.cwd(), contentDirectory(".")],
      },
      proxy: {
        "/pagefind": {
          target: pagefindDevServerUrl,
          changeOrigin: true,
          secure: false,
        },
      },
    },
  },
});
