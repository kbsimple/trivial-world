/**
 * Global pack-catalog comparison helpers.
 *
 * Used by the pack store to decide whether ONE global "updates available"
 * signal should be shown. There are deliberately no per-pack update actions.
 */
import type { PackIndexEntry } from '@trivial-world/types';

type CatalogEntry = Pick<PackIndexEntry, 'id' | 'checksum'>;

/**
 * Deterministic fingerprint of a pack catalog: sorted "id:checksum" pairs.
 * Order-independent, so a reordered index is not treated as an update.
 */
export function catalogFingerprint(packs: readonly CatalogEntry[]): string {
  return packs
    .map(p => `${p.id}:${p.checksum}`)
    .sort()
    .join('|');
}

/** True when two catalogs differ in pack IDs or checksums. */
export function catalogsDiffer(
  a: readonly CatalogEntry[],
  b: readonly CatalogEntry[],
): boolean {
  return catalogFingerprint(a) !== catalogFingerprint(b);
}

/**
 * Find offline-cached packs whose stored data is stale relative to the index.
 *
 * - A pack whose stored checksum differs from the index checksum is stale.
 * - A pack that is no longer in the index is stale (removed).
 * - A pack with no stored checksum (e.g. cached implicitly while playing
 *   online) is NOT treated as stale, because there is nothing to compare.
 */
export function findStaleOfflinePacks(
  index: readonly CatalogEntry[],
  offlineChecksums: Record<string, string | null>,
): { changed: string[]; removed: string[] } {
  const indexById = new Map(index.map(p => [p.id, p.checksum]));
  const changed: string[] = [];
  const removed: string[] = [];
  for (const [packId, stored] of Object.entries(offlineChecksums)) {
    if (!indexById.has(packId)) {
      removed.push(packId);
    } else if (stored != null && stored !== indexById.get(packId)) {
      changed.push(packId);
    }
  }
  return { changed, removed };
}

export interface PackUpdateStatus {
  hasUpdates: boolean;
  /** Concise global message, or null when nothing changed. */
  summary: string | null;
  newPackCount: number;
}

/**
 * Compare the remote catalog against what the app currently shows and what
 * is cached offline, and produce a single global update status.
 *
 * @param loaded Catalog currently shown (availablePacks). Empty means the
 *   initial load has not produced a catalog yet, so it is not compared.
 */
export function detectPackUpdates(
  loaded: readonly CatalogEntry[],
  remote: readonly CatalogEntry[],
  offlineChecksums: Record<string, string | null> = {},
): PackUpdateStatus {
  const loadedIds = new Set(loaded.map(p => p.id));
  const newPackCount = loaded.length > 0
    ? remote.filter(p => !loadedIds.has(p.id)).length
    : 0;
  const catalogChanged = loaded.length > 0 && catalogsDiffer(loaded, remote);
  const stale = findStaleOfflinePacks(remote, offlineChecksums);
  const offlineStale = stale.changed.length > 0 || stale.removed.length > 0;

  if (!catalogChanged && !offlineStale) {
    return { hasUpdates: false, summary: null, newPackCount: 0 };
  }

  let summary: string;
  if (newPackCount > 0) {
    summary = newPackCount === 1 ? '1 new pack available' : `${newPackCount} new packs available`;
  } else if (catalogChanged) {
    summary = 'Pack updates available';
  } else {
    summary = 'Updates available for downloaded packs';
  }
  return { hasUpdates: true, summary, newPackCount };
}
