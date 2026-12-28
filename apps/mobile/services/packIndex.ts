import { PackIndexEntrySchema, PackIndexEntry } from '@trivial-world/types';
import { GENERATOR_PACK_INDEX_URL } from '../constants/packConfig';
import { setCachedPackIndex, getCachedPackIndex } from './packCache';

/**
 * Pack index response from generator
 */
interface PackIndexResponse {
  packs: PackIndexEntry[];
  pagination?: {
    page: number;
    limit: number;
    total: number;
  };
}

export interface FetchPackIndexOptions {
  /**
   * Bypass every cache layer: adds a cache-busting "?t=" query (which also
   * skips the service worker's packs.json runtime route, whose pattern only
   * matches the bare URL) and uses `cache: 'no-store'`. A forced fetch that
   * fails throws instead of silently falling back to the IDB-cached index,
   * so callers can tell fresh data from stale data.
   */
  forceReload?: boolean;
  /**
   * When false, the result is not written through to the IDB "pack-index"
   * entry and there is no IDB fallback. Used by background update checks so
   * they never overwrite cached state before the user taps Reload.
   * Defaults to true.
   */
  persist?: boolean;
}

/** Workbox runtime cache used for /api/v1/packs.json (see scripts/build-sw.mjs). */
const PACK_INDEX_SW_CACHE = 'pack-index-cache';

/**
 * Best-effort removal of the service worker's cached packs.json copies.
 * Workbox prefixes cache names with its cacheId (e.g. "tw-v3-pack-index-cache"),
 * so match by suffix.
 */
async function clearServiceWorkerPackIndexCache(): Promise<void> {
  try {
    if (typeof caches === 'undefined' || !caches) return;
    const names = await caches.keys();
    await Promise.all(
      names
        .filter(n => n === PACK_INDEX_SW_CACHE || n.endsWith(`-${PACK_INDEX_SW_CACHE}`))
        .map(n => caches.delete(n))
    );
  } catch {
    // Cache API unavailable or blocked — the cache-busting query still applies.
  }
}

/**
 * Fetch available packs from the generator index
 * Per D-03: Hardcoded URL, not user-configurable
 * Per CLOUD-03: Includes version info for update detection
 *
 * Web/PWA-only (Phase 24-02 collapse): the IDB write-through and offline
 * fallback are the sole code path — the former web-only branch is inlined
 * as the only path.
 *
 * @returns Promise resolving to array of validated pack entries
 * @throws Error if fetch fails or response is invalid
 */
export async function fetchPackIndex(options: FetchPackIndexOptions = {}): Promise<PackIndexEntry[]> {
  const forceReload = options.forceReload === true;
  const persist = options.persist !== false;
  try {
    let url = GENERATOR_PACK_INDEX_URL;
    const init: RequestInit = {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
      },
    };
    if (forceReload) {
      await clearServiceWorkerPackIndexCache();
      url = `${GENERATOR_PACK_INDEX_URL}?t=${Date.now()}`;
      init.cache = 'no-store';
    }

    const response = await fetch(url, init);

    if (!response.ok) {
      throw new Error(`Failed to fetch pack index: ${response.status} ${response.statusText}`);
    }

    const data: PackIndexResponse = await response.json();

    // Validate each pack entry with Zod
    // IN-02: Track invalid entries for debugging
    const validPacks: PackIndexEntry[] = [];
    const invalidPacks: { pack: unknown; error: string }[] = [];

    for (const pack of data.packs) {
      const result = PackIndexEntrySchema.safeParse(pack);
      if (result.success) {
        validPacks.push(result.data);
      } else {
        invalidPacks.push({ pack, error: result.error.message });
      }
    }

    if (invalidPacks.length > 0) {
      console.warn(`${invalidPacks.length} invalid pack entries skipped`);
      // Log details for debugging
      for (const { pack, error } of invalidPacks) {
        console.warn(`Invalid pack entry: ${error}`, pack);
      }
    }

    // Cache to IDB for offline use (write-through — sole path after 24-02 collapse)
    if (persist) {
      await setCachedPackIndex(validPacks);
    }
    return validPacks;
  } catch (error) {
    // Forced/non-persisting fetches must surface failures to the caller.
    if (forceReload || !persist) {
      throw error;
    }
    // Offline fallback: serve IDB-cached index (sole path after 24-02 collapse)
    const cached = await getCachedPackIndex();
    if (cached) {
      console.warn('fetchPackIndex: offline — serving cached pack index from IDB');
      return cached;
    }
    console.error('Error fetching pack index:', error);
    throw error;
  }
}
