import assert from "node:assert/strict";
import { test } from "node:test";
import { iiifChildren } from "../src/lib/iiif-membership.ts";

test("navigation resolves canonical IDs independently of aliases and output slugs", () => {
  const leaf = {
    id: "https://canonical.example/leaf",
    "hss:slug": "manifests/leaf",
  };
  const nested = {
    id: "https://canonical.example/nested",
    "hss:slug": "collections/nested",
  };
  const resources = { "manifests/leaf": leaf, "collections/nested": nested };
  assert.deepEqual(iiifChildren(resources, [nested.id, leaf.id]), [
    nested,
    leaf,
  ]);
  // A shared child still appears under each parent; membership is not flattened.
  assert.deepEqual(iiifChildren(resources, [leaf.id]), [leaf]);
  assert.deepEqual(iiifChildren(resources, []), []);
  assert.deepEqual(iiifChildren({}, [leaf.id]), []);
});

test("canonical membership resolves fetch aliases and rewritten collection IDs", () => {
  const alias = { id: "https://upstream.example/alias" };
  const nested = { id: "https://site.example/iiif/nested/collection.json" };
  const resources = { manifest: alias, nested };
  const canonicalSlugs = {
    "https://canonical.example/manifest": "manifest",
    "https://canonical.example/nested": "nested",
  };
  assert.deepEqual(
    iiifChildren(resources, Object.keys(canonicalSlugs), canonicalSlugs),
    [alias, nested],
  );
});
