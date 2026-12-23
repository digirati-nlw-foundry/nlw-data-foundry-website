// Canonical direct membership comes from HSS metadata, including paginated children.
export function iiifChildren<T extends { id: string }>(
  resources: Record<string, T>,
  childIds: string[],
  canonicalSlugs: Record<string, string> = {},
): T[] {
  const byId = new Map(
    Object.values(resources).map((resource) => [resource.id, resource]),
  );
  return childIds.flatMap((id) => {
    const resource = resources[canonicalSlugs[id]] || byId.get(id);
    return resource ? [resource] : [];
  });
}
