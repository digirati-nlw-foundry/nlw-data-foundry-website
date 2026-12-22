import { basename, resolve, sep } from "node:path";

export function iiifConfigDirectory() {
  const directory = resolve(process.env.IIIF_CONFIG_DIR || "./iiif-config");
  if (basename(directory) !== "iiif-config")
    throw new Error("IIIF_CONFIG_DIR must point to an iiif-config directory.");
  return directory;
}

// Reload the inline policy overrides as well as HSS when folder inputs change.
export function watchIiifConfig(directory) {
  return {
    name: "foundry-iiif-config",
    configureServer(server) {
      let timer;
      server.watcher.add(directory);
      const changed = (_event, file) => {
        const path = resolve(file);
        if (path !== directory && !path.startsWith(`${directory}${sep}`))
          return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          server
            .restart()
            .catch((error) => server.config.logger.error(String(error)));
        }, 100);
      };
      server.watcher.on("all", changed);
      server.httpServer?.once("close", () => {
        clearTimeout(timer);
        server.watcher.off("all", changed);
      });
    },
  };
}
