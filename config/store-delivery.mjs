// Dataset imports stay live. Authored JSON and explicitly curated stores use HSS.
export function isLiveStore(store) {
  return (
    store.type === "iiif-remote" && store.config?.foundry?.delivery !== "hss"
  );
}

export function liveSources(store) {
  return [...new Set([store.url, ...(store.urls ?? [])].filter(Boolean))];
}
