import assert from "node:assert/strict";
import { test } from "node:test";
import { isLiveStore, liveSources } from "../config/store-delivery.mjs";
import { parseDocument, preview, source } from "../src/lib/remote-iiif.ts";

test("only ordinary remote stores bypass HSS", () => {
  const store = {
    type: "iiif-remote",
    url: "https://example.org/a",
    urls: ["https://example.org/a", "https://example.org/b"],
  };
  assert.ok(isLiveStore(store));
  assert.deepEqual(liveSources(store), store.urls);
  assert.equal(isLiveStore({ type: "iiif-json" }), false);
  assert.equal(
    isLiveStore({ ...store, config: { foundry: { delivery: "hss" } } }),
    false,
  );
});

test("Presentation 2 mixed collections and Image API services", () => {
  const doc = parseDocument(
    {
      "@type": "sc:Collection",
      manifests: [{ "@id": "https://example.org/m", label: "Test" }],
      collections: [
        { "@id": "https://example.org/c", "@type": "sc:Collection" },
      ],
    },
    "en",
  );
  assert.equal(doc.items[0].collection, true);
  assert.equal(doc.items[1].label, "Test");
  const image = preview(
    {
      images: [{ resource: { service: { "@id": "https://example.org/i/" } } }],
    },
    400,
  );
  assert.equal(image, "https://example.org/i/full/400,/0/default.jpg");
});

test("Presentation 3 Welsh labels, canvases and safe links", () => {
  const doc = parseDocument(
    {
      type: "Manifest",
      label: { cy: ["Llun"], en: ["Image"] },
      items: [
        { items: [{ items: [{ body: { id: "https://example.org/a.jpg" } }] }] },
      ],
    },
    "cy",
  );
  assert.equal(doc.title, "Llun");
  assert.equal(doc.thumbnail, "https://example.org/a.jpg");
  assert.equal(source("javascript:alert(1)"), undefined);
  assert.equal(source("https://user:pass@example.org"), undefined);
  assert.throws(() => parseDocument({ type: "Other" }, "en"));
});
