import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { platformStorage } from '../services/platformStorage';
import { PackIndexEntry, Category, Difficulty, PackCombo, QuestionPackSchema } from '@trivial-world/types';
import { fetchPackIndex } from '../services/packIndex';
import {
  getCachedPackChecksum,
  setCachedPackQuestions,
  setCachedPackChecksum,
  setCachedPackIndex,
  getOfflinePackIds,
  deleteCachedPack,
  requestPersistentStorage,
} from '../services/packCache';
import { detectPackUpdates } from '../services/packCatalog';
import { usePlayerStore } from './playerStore';

/**
 * Pack store state
 * Per CONTEXT.md: Pack selection, category/difficulty filtering, download state
 */
interface PackState {
  // Available packs from index (D-03: fetched from hardcoded URL)
  availablePacks: PackIndexEntry[];
  // IDs of downloaded packs (in WatermelonDB)
  downloadedPackIds: string[];
  // Currently active pack for gameplay (D-15: only one active)
  activePackId: string | null;
  // Dynamic multi-pack selection (set when user picks 2+ packs without naming a combo)
  activePackIdList: string[] | null; // null = single-pack mode (use activePackId)
  // User-created combos (blend of multiple packs), persisted
  savedCombos: PackCombo[];
  // Currently active combo for game-level selection (null = single pack via activePackId)
  activeComboId: string | null;
  // Category filter (D-05: before game start)
  enabledCategories: Category[] | null; // null = all enabled
  // Difficulty filter (D-06: optional pre-game setting)
  enabledDifficulties: Difficulty[] | null; // null = all enabled
  // Loading states
  isLoading: boolean;
  isDownloading: boolean;
  downloadProgress: number; // 0-100
  downloadBytesWritten: number; // Actual bytes downloaded
  downloadError: string | null;

  // Web-only: IDs of packs cached in IndexedDB (separate from native downloadedPackIds)
  offlinePackIds: string[];

  // Global pack-update signal (no per-pack update actions)
  hasPackUpdates: boolean;
  packUpdateSummary: string | null;
  isReloadingPacks: boolean;

  // Actions
  fetchAvailablePacks: () => Promise<void>;
  checkForPackUpdates: () => Promise<void>;
  forceReloadPacks: () => Promise<void>;
  downloadPack: (entry: PackIndexEntry) => Promise<void>;
  downloadPackForOffline: (entry: PackIndexEntry) => Promise<void>;
  refreshDownloadedPacks: () => Promise<void>;
  refreshOfflinePackIds: () => Promise<void>;
  selectPack: (packId: string) => Promise<void>;
  selectPackList: (packIds: string[]) => Promise<void>;
  createCombo: (name: string, packIds: string[]) => void;
  deleteCombo: (comboId: string) => void;
  selectCombo: (comboId: string | null) => void;
  setEnabledCategories: (categories: Category[] | null) => void;
  setEnabledDifficulties: (difficulties: Difficulty[] | null) => void;
  setDownloadProgress: (progress: number) => void;
  clearDownloadError: () => void;
}

export const usePackStore = create<PackState>()(
  persist(
    (set, get) => ({
      availablePacks: [],
      downloadedPackIds: [],
      activePackId: null,
      activePackIdList: null,
      savedCombos: [],
      activeComboId: null,
      enabledCategories: null, // null = all categories enabled
      enabledDifficulties: null, // null = all difficulties enabled
      isLoading: false,
      isDownloading: false,
      downloadProgress: 0,
      downloadBytesWritten: 0,
      downloadError: null,
      offlinePackIds: [],
      hasPackUpdates: false,
      packUpdateSummary: null,
      isReloadingPacks: false,

      fetchAvailablePacks: async () => {
        set({ isLoading: true });
        try {
          const packs = await fetchPackIndex();
          set({ availablePacks: packs, isLoading: false });
          // Cache index to IDB for offline use (fire-and-forget — noop on native)
          setCachedPackIndex(packs).catch(err =>
            console.warn('fetchAvailablePacks: failed to cache pack index:', err)
          );
        } catch (error) {
          console.error('Failed to fetch pack index:', error);
          set({ isLoading: false });
          throw error;
        }
      },

      /**
       * Background check for a newer pack catalog or stale offline packs.
       * Sets the single global hasPackUpdates flag; never replaces
       * availablePacks or the cached index (that happens on Reload).
       * Network failures (offline) are ignored silently.
       */
      checkForPackUpdates: async () => {
        if (get().isReloadingPacks) return;
        let remote: PackIndexEntry[];
        try {
          remote = await fetchPackIndex({ forceReload: true, persist: false });
        } catch {
          return; // offline or unreachable — stay quiet
        }
        try {
          const offlineIds = await getOfflinePackIds();
          const offlineChecksums: Record<string, string | null> = {};
          for (const id of offlineIds) {
            offlineChecksums[id] = await getCachedPackChecksum(id);
          }
          const status = detectPackUpdates(get().availablePacks, remote, offlineChecksums);
          set({ hasPackUpdates: status.hasUpdates, packUpdateSummary: status.summary });
        } catch (error) {
          console.warn('checkForPackUpdates: could not inspect offline packs:', error);
        }
      },

      /**
       * Global force reload: fetch the fresh index (bypassing caches), apply it,
       * and refresh every offline-cached pack whose stored checksum is stale.
       * Stale packs that cannot be re-downloaded keep their cached copy (so
       * offline play still works) and the banner stays visible for a retry;
       * packs removed from the catalog are dropped from the cache.
       */
      forceReloadPacks: async () => {
        if (get().isReloadingPacks) return;
        set({ isReloadingPacks: true });
        try {
          const packs = await fetchPackIndex({ forceReload: true });
          set({ availablePacks: packs });
          await setCachedPackIndex(packs).catch(err =>
            console.warn('forceReloadPacks: failed to cache pack index:', err)
          );

          const indexById = new Map(packs.map(p => [p.id, p]));
          let offlineIds: string[] = [];
          try {
            offlineIds = await getOfflinePackIds();
          } catch (error) {
            console.warn('forceReloadPacks: could not list offline packs:', error);
          }

          let refreshFailures = 0;
          await Promise.allSettled(offlineIds.map(async (id) => {
            const entry = indexById.get(id);
            if (!entry) {
              await deleteCachedPack(id);
              return;
            }
            const stored = await getCachedPackChecksum(id);
            // Unknown checksum (implicitly cached while playing): refresh it too,
            // since it may be stale and there is nothing to compare.
            if (stored === entry.checksum) return;
            try {
              const sep = entry.downloadUrl.includes('?') ? '&' : '?';
              const res = await fetch(`${entry.downloadUrl}${sep}t=${Date.now()}`, { cache: 'no-store' });
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
              const result = QuestionPackSchema.safeParse(await res.json());
              if (!result.success) throw new Error('Pack validation failed');
              await setCachedPackQuestions(id, result.data.questions);
              await setCachedPackChecksum(id, entry.checksum);
            } catch (error) {
              // Keep the existing offline copy so offline play still works;
              // keep the banner up so the user can retry.
              refreshFailures += 1;
              console.warn(`forceReloadPacks: could not refresh offline pack ${id}, keeping cached copy:`, error);
            }
          }));

          try {
            set({ offlinePackIds: await getOfflinePackIds() });
          } catch (error) {
            console.warn('forceReloadPacks: could not refresh offline pack ids:', error);
          }

          if (refreshFailures > 0) {
            set({ hasPackUpdates: true, packUpdateSummary: 'Some downloaded packs could not be updated' });
          } else {
            set({ hasPackUpdates: false, packUpdateSummary: null });
          }
        } catch (error) {
          // Keep the current list and banner; the user can retry.
          console.warn('forceReloadPacks: failed to fetch fresh pack index:', error);
        } finally {
          set({ isReloadingPacks: false });
        }

        // Also check for a pending service worker (app shell) update.
        try {
          if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
            const registration = await navigator.serviceWorker.getRegistration();
            registration?.update().catch(() => {});
          }
        } catch {
          // ignore
        }
      },

      downloadPack: async (entry: PackIndexEntry) => {
        // Web/PWA-only (Phase 24-02 collapse): delegates to the IDB offline
        // download path — the former native downloader was deleted in 24-01.
        await get().downloadPackForOffline(entry);
      },

      downloadPackForOffline: async (entry: PackIndexEntry) => {
        set({ isDownloading: true, downloadProgress: 0, downloadBytesWritten: 0, downloadError: null });
        try {
          // Skip re-download if checksum unchanged
          const storedChecksum = await getCachedPackChecksum(entry.id);
          if (storedChecksum === entry.checksum) {
            set({ isDownloading: false, downloadProgress: 100 });
            return;
          }

          // Streaming fetch with progress reporting
          const res = await fetch(entry.downloadUrl);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const reader = res.body!.getReader();
          const chunks: Uint8Array[] = [];
          let bytesWritten = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(value);
            bytesWritten += value.length;
            set({
              downloadBytesWritten: bytesWritten,
              downloadProgress: entry.size > 0
                ? Math.round((bytesWritten / entry.size) * 100)
                : 0,
            });
          }

          // Decode + parse + validate
          const text = new TextDecoder().decode(
            chunks.reduce((acc, c) => {
              const r = new Uint8Array(acc.length + c.length);
              r.set(acc);
              r.set(c, acc.length);
              return r;
            }, new Uint8Array(0))
          );
          const result = QuestionPackSchema.safeParse(JSON.parse(text));
          if (!result.success) throw new Error('Pack validation failed');

          // Store in IndexedDB
          await setCachedPackQuestions(entry.id, result.data.questions);
          await setCachedPackChecksum(entry.id, entry.checksum);

          // Request persistent storage on first download
          await requestPersistentStorage();

          // Refresh offline pack IDs
          const offlineIds = await getOfflinePackIds();
          set({ offlinePackIds: offlineIds, isDownloading: false, downloadProgress: 100 });
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : 'Download failed';
          set({
            isDownloading: false,
            downloadProgress: 0,
            downloadBytesWritten: 0,
            downloadError: errorMessage,
          });
          throw error;
        }
      },

      refreshDownloadedPacks: async () => {
        // Web/PWA-only (Phase 24-02 collapse): the native WatermelonDB
        // downloadedPackIds list no longer exists. On web, offline pack
        // availability is surfaced via refreshOfflinePackIds (IDB-backed).
        // This function is retained as a no-op for callers that still
        // reference it; downloadedPackIds stays [].
        return;
      },

      refreshOfflinePackIds: async () => {
        const offlineIds = await getOfflinePackIds();
        set({ offlinePackIds: offlineIds });
      },

      selectPack: async (packId: string) => {
        set({ activePackId: packId, activePackIdList: null });
      },

      selectPackList: async (packIds: string[]) => {
        if (packIds.length === 0) return;
        set({ activePackId: packIds[0], activePackIdList: packIds, activeComboId: null });
      },

      createCombo: (name: string, packIds: string[]) => {
        const id = (typeof crypto !== 'undefined' && crypto.randomUUID)
          ? crypto.randomUUID()
          : `combo-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`;
        const combo: PackCombo = { id, name, packIds, createdAt: new Date().toISOString() };
        set((state) => ({ savedCombos: [...state.savedCombos, combo] }));
      },

      deleteCombo: (comboId: string) => {
        set((state) => ({
          savedCombos: state.savedCombos.filter(c => c.id !== comboId),
          activeComboId: state.activeComboId === comboId ? null : state.activeComboId,
        }));
        // F-01: clear stale comboId from any player that had this combo assigned
        const { players, updatePlayerCombo } = usePlayerStore.getState();
        players
          .filter((p) => p.comboId === comboId)
          .forEach((p) => updatePlayerCombo(p.id, null));
      },

      selectCombo: (comboId: string | null) => set({ activeComboId: comboId }),

      setEnabledCategories: (categories: Category[] | null) => {
        set({ enabledCategories: categories });
      },

      setEnabledDifficulties: (difficulties: Difficulty[] | null) => {
        set({ enabledDifficulties: difficulties });
      },

      setDownloadProgress: (progress: number) => {
        set({ downloadProgress: progress });
      },

      clearDownloadError: () => {
        set({ downloadError: null });
      },
    }),
    {
      name: 'trivial-world-packs',
      storage: createJSONStorage(() => platformStorage),
      partialize: (state) => ({
        downloadedPackIds: state.downloadedPackIds,
        offlinePackIds: state.offlinePackIds,
        activePackId: state.activePackId,
        activePackIdList: state.activePackIdList,
        enabledCategories: state.enabledCategories,
        enabledDifficulties: state.enabledDifficulties,
        savedCombos: state.savedCombos,
        activeComboId: state.activeComboId,
      }),
    }
  )
);