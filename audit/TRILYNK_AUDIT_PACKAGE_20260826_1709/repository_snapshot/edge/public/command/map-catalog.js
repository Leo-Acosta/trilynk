export function validateMapCatalog(catalog) {
  if (!catalog || catalog.version !== 1 || !Array.isArray(catalog.packages)) return { ok: false, errors: ["catalog_invalid"] };
  const errors = [];
  const ids = new Set();
  for (const entry of catalog.packages) {
    if (!entry?.id || ids.has(entry.id)) errors.push(`invalid_or_duplicate_id:${entry?.id ?? "missing"}`);
    ids.add(entry?.id);
    if (!entry?.file || entry.format !== "pmtiles") errors.push(`invalid_file:${entry?.id ?? "missing"}`);
    if (!Array.isArray(entry.bounds) || entry.bounds.length !== 4 || entry.bounds.some((value) => !Number.isFinite(Number(value)))) errors.push(`invalid_bounds:${entry?.id ?? "missing"}`);
    if (!/^[a-f0-9]{64}$/i.test(entry.sha256 ?? "")) errors.push(`invalid_sha256:${entry?.id ?? "missing"}`);
  }
  return { ok: errors.length === 0, errors };
}

export function smallestVerifiedMapForPoint(catalog, point) {
  return (catalog?.packages ?? [])
    .filter((entry) => entry.status === "verified" && covers(entry.bounds, point))
    .sort((a, b) => area(a.bounds) - area(b.bounds))[0] ?? null;
}

export function verifiedFallback(catalog, preferredId) {
  const packages = catalog?.packages ?? [];
  return packages.find((entry) => entry.id === preferredId && entry.status === "verified")
    ?? packages.find((entry) => entry.fallback && entry.status === "verified")
    ?? packages.find((entry) => entry.status === "verified")
    ?? null;
}

function covers(bounds, point) {
  return Number(point?.lon) >= Number(bounds?.[0]) && Number(point?.lon) <= Number(bounds?.[2])
    && Number(point?.lat) >= Number(bounds?.[1]) && Number(point?.lat) <= Number(bounds?.[3]);
}
function area(bounds) { return Math.abs((Number(bounds?.[2]) - Number(bounds?.[0])) * (Number(bounds?.[3]) - Number(bounds?.[1]))); }
