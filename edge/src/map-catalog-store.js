import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export function validateServerMapCatalog(catalog) {
  if (catalog?.version !== 1 || !Array.isArray(catalog.packages)) return false;
  const ids = new Set();
  return catalog.packages.every((entry) => {
    const valid = typeof entry?.id === "string" && !ids.has(entry.id)
      && typeof entry.file === "string" && path.basename(entry.file) === entry.file
      && entry.format === "pmtiles"
      && Array.isArray(entry.bounds) && entry.bounds.length === 4 && entry.bounds.every(Number.isFinite)
      && Number.isSafeInteger(entry.sizeBytes) && entry.sizeBytes > 0
      && /^[a-f0-9]{64}$/i.test(entry.sha256 ?? "")
      && ["verified", "rejected", "pending"].includes(entry.status);
    ids.add(entry?.id);
    return valid;
  });
}

export async function readMapSelection(mapsDir, catalog) {
  const fallbackId = catalog?.activeId ?? catalog?.packages?.find((entry) => entry.fallback)?.id ?? null;
  try {
    const selection = JSON.parse(await fs.readFile(path.join(path.resolve(mapsDir), "maps-selection.json"), "utf8"));
    const selected = catalog?.packages?.find((entry) => entry.id === selection.activeId && entry.status === "verified");
    return selected ? { activeId: selected.id, source: "persisted" } : { activeId: fallbackId, source: "fallback" };
  } catch (error) {
    if (error.code !== "ENOENT") return { activeId: fallbackId, source: "invalid_selection", error: error.message };
    return { activeId: fallbackId, source: "catalog" };
  }
}

export async function activateMapPackage({ mapsDir, packageId }) {
  const resolvedDir = path.resolve(mapsDir);
  const catalog = JSON.parse(await fs.readFile(path.join(resolvedDir, "catalog.json"), "utf8"));
  if (!validateServerMapCatalog(catalog)) throw new Error("map_catalog_invalid");
  const entry = catalog.packages.find((candidate) => candidate.id === packageId);
  if (!entry) throw new Error("map_package_not_found");
  if (entry.status !== "verified") throw new Error("map_package_not_verified");

  const verification = await verifyMapPackage({ mapsDir: resolvedDir, packageId, catalog });
  const sha256 = verification.sha256;

  const previous = await readMapSelection(resolvedDir, catalog);

  const selection = {
    version: 1,
    activeId: entry.id,
    previousActiveId: previous.activeId && previous.activeId !== entry.id ? previous.activeId : null,
    file: entry.file,
    sha256,
    selectedAt: new Date().toISOString()
  };
  const target = path.join(resolvedDir, "maps-selection.json");
  const temporary = `${target}.${process.pid}.tmp`;
  await fs.writeFile(temporary, `${JSON.stringify(selection, null, 2)}\n`, "utf8");
  await fs.rename(temporary, target);
  return { ok: true, entry, selection };
}

export async function verifyMapPackage({ mapsDir, packageId, catalog: suppliedCatalog = null }) {
  const resolvedDir = path.resolve(mapsDir);
  const catalog = suppliedCatalog ?? JSON.parse(await fs.readFile(path.join(resolvedDir, "catalog.json"), "utf8"));
  if (!validateServerMapCatalog(catalog)) throw new Error("map_catalog_invalid");
  const entry = catalog.packages.find((candidate) => candidate.id === packageId);
  if (!entry) throw new Error("map_package_not_found");
  if (entry.status !== "verified") throw new Error("map_package_not_verified");
  const filePath = path.join(resolvedDir, entry.file);
  const stat = await fs.stat(filePath);
  if (stat.size !== entry.sizeBytes) throw new Error("map_package_size_mismatch");
  const handle = await fs.open(filePath, "r");
  try {
    const header = Buffer.alloc(8);
    await handle.read(header, 0, header.length, 0);
    if (header.subarray(0, 7).toString("ascii") !== "PMTiles" || header[7] !== 3) throw new Error("map_package_header_invalid");
  } finally {
    await handle.close();
  }
  const sha256 = createHash("sha256").update(await fs.readFile(filePath)).digest("hex");
  if (sha256.toLowerCase() !== entry.sha256.toLowerCase()) throw new Error("map_package_hash_mismatch");
  return { ok: true, entry, sha256, sizeBytes: stat.size, verifiedAt: new Date().toISOString() };
}

export async function rollbackMapPackage({ mapsDir }) {
  const resolvedDir = path.resolve(mapsDir);
  const catalog = JSON.parse(await fs.readFile(path.join(resolvedDir, "catalog.json"), "utf8"));
  if (!validateServerMapCatalog(catalog)) throw new Error("map_catalog_invalid");
  const selectionPath = path.join(resolvedDir, "maps-selection.json");
  const selection = JSON.parse(await fs.readFile(selectionPath, "utf8"));
  const targetId = selection.previousActiveId;
  if (!targetId || targetId === selection.activeId) throw new Error("map_rollback_not_available");
  return activateMapPackage({ mapsDir: resolvedDir, packageId: targetId });
}
