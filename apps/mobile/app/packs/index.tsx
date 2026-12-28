import { useState, useEffect, useRef } from 'react';
import { View, Text, FlatList, Pressable, ActivityIndicator, StyleSheet, Alert, LayoutAnimation } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { usePlayerStore } from '../../stores/playerStore';
import { useTheme } from 'tamagui';
import { usePackStore } from '../../stores/packStore';
import { PackCard } from '../../components/PackCard';
import { PackDetailsModal } from '../../components/PackDetailsModal';
import { DownloadProgress } from '../../components/DownloadProgress';
import { CategoryFilter } from '../../components/CategoryFilter';
import { DifficultyFilter } from '../../components/DifficultyFilter';
import { Category, Difficulty, PackIndexEntry } from '@trivial-world/types';
import { hasUpdateAvailable } from '../../utils/versionCompare';

/**
 * Pack selection screen
 * Per D-01: Pack selection BEFORE setup screen
 * Per CONF-01: Shows available packs with metadata
 * Per D-05/D-06: Category and difficulty filters
 * Per D-13: Shows "Update Available" badge (version comparison in 08-03)
 */
export default function PackSelectionScreen() {
  const router = useRouter();
  const theme = useTheme();

  // Pack store state and actions
  const {
    availablePacks,
    downloadedPackIds,
    activePackId,
    enabledCategories,
    enabledDifficulties,
    isLoading,
    isDownloading,
    downloadProgress,
    downloadBytesWritten,
    downloadError,
    fetchAvailablePacks,
    selectPack,
    selectPackList,
    savedCombos,
    createCombo,
    setEnabledCategories,
    setEnabledDifficulties,
    clearDownloadError,
    offlinePackIds,
    downloadPackForOffline,
    refreshOfflinePackIds,
    hasPackUpdates,
    packUpdateSummary,
    isReloadingPacks,
    checkForPackUpdates,
    forceReloadPacks,
  } = usePackStore();

  // Local state
  const [selectedPack, setSelectedPack] = useState<PackIndexEntry | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  // Multi-pack dynamic selection
  const [selectedPackIds, setSelectedPackIds] = useState<string[]>([]);
  // D-14: Downloaded pack versions for semver comparison
  const [downloadedPackVersions, setDownloadedPackVersions] = useState<Record<string, string>>({});
  // WR-01: Track pack that caused download error for retry
  const errorPackRef = useRef<PackIndexEntry | null>(null);
  // Collapsible filters
  const [filtersExpanded, setFiltersExpanded] = useState(false);

  // Per-player mode: read targetPlayerId URL param
  const { targetPlayerId } = useLocalSearchParams<{ targetPlayerId?: string }>();
  const { players, updatePlayerPack, updatePlayerCombo } = usePlayerStore();

  // Look up the target player for title display
  const targetPlayer = targetPlayerId
    ? players.find(p => p.id === targetPlayerId) ?? null
    : null;

  const toggleFilters = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setFiltersExpanded(prev => !prev);
  };

  // Fetch available packs on mount, then check (globally) whether any
  // offline-cached pack is stale relative to the fresh index.
  useEffect(() => {
    fetchAvailablePacks()
      .then(() => checkForPackUpdates())
      .catch((error) => {
        console.error('Failed to fetch pack index:', error);
        Alert.alert('Error', 'Failed to load available packs. Please try again.');
      });
  }, []);

  // When the user returns to an open tab / installed PWA, check for catalog
  // changes deployed in the meantime (30s cooldown to avoid spamming).
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    let lastCheck = Date.now();
    const maybeCheck = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastCheck < 30000) return;
      lastCheck = now;
      checkForPackUpdates();
    };
    document.addEventListener('visibilitychange', maybeCheck);
    window.addEventListener('focus', maybeCheck);
    return () => {
      document.removeEventListener('visibilitychange', maybeCheck);
      window.removeEventListener('focus', maybeCheck);
    };
  }, []);

  const handleReloadPacks = () => {
    forceReloadPacks();
  };

  // Hydrate offlinePackIds from IndexedDB on mount (web/PWA-only after 24-02 collapse)
  useEffect(() => {
    refreshOfflinePackIds();
  }, []);

  // D-14: On web/PWA there is no WatermelonDB-downloaded pack version to
  // compare against, so downloadedPackVersions stays empty and
  // checkHasUpdateAvailable always returns false. The former native
  // WatermelonDB version-load was removed in 24-01.
  useEffect(() => {
    setDownloadedPackVersions({});
  }, [downloadedPackIds]);

  // Show download error alert (D-11)
  // WR-01: Use ref to avoid stale closure in retry handler
  useEffect(() => {
    if (downloadError) {
      const packToRetry = errorPackRef.current;
      Alert.alert(
        'Download Failed',
        `${downloadError}\n\nTap "Retry" to try again.`,
        [
          { text: 'Cancel', style: 'cancel', onPress: () => {
            clearDownloadError();
            errorPackRef.current = null;
          }},
          { text: 'Retry', onPress: () => {
            if (packToRetry) {
              handleDownloadForOffline(packToRetry);
            }
          }},
        ]
      );
    }
  }, [downloadError]);

  const handlePackPress = (pack: PackIndexEntry) => {
    setSelectedPack(pack);
    setModalVisible(true);
  };

  const handleDownloadForOffline = async (pack: PackIndexEntry) => {
    errorPackRef.current = pack;
    try {
      await downloadPackForOffline(pack);
    } catch (error) {
      console.error('Offline download failed:', error);
    }
  };

  const handleSelectPack = async (packId: string) => {
    if (targetPlayerId) {
      // Per-player mode: toggle selection (same multi-select flow as game-level)
      togglePackSelection(packId);
      setModalVisible(false);
    } else {
      await selectPack(packId);
      setModalVisible(false);
      setSelectedPackIds([]);
      router.push('/game/setup');
    }
  };

  const handleConfirmForPlayer = () => {
    if (!targetPlayerId || selectedPackIds.length === 0) return;
    if (selectedPackIds.length === 1) {
      updatePlayerPack(targetPlayerId, selectedPackIds[0]);
    } else {
      const packNames = selectedPackIds
        .map(id => availablePacks.find(p => p.id === id)?.name ?? id)
        .join(' + ');
      const autoName = `${targetPlayer?.name || 'Player'}: ${packNames}`;
      createCombo(autoName, selectedPackIds);
      const latestCombos = usePackStore.getState().savedCombos;
      const newCombo = latestCombos[latestCombos.length - 1];
      if (newCombo) updatePlayerCombo(targetPlayerId, newCombo.id);
    }
    setSelectedPackIds([]);
    router.back();
  };

  const handleSelectComboForPlayer = (comboId: string) => {
    if (targetPlayerId) {
      updatePlayerCombo(targetPlayerId, comboId);
      router.back();
    }
  };

  const togglePackSelection = (packId: string) => {
    setSelectedPackIds((prev) =>
      prev.includes(packId) ? prev.filter((id) => id !== packId) : [...prev, packId]
    );
  };

  const handlePlaySelected = async () => {
    if (selectedPackIds.length === 1) {
      await selectPack(selectedPackIds[0]);
    } else {
      await selectPackList(selectedPackIds);
    }
    setSelectedPackIds([]);
    router.push('/game/setup');
  };

  const handleCategoryToggle = (category: Category) => {
    const current = enabledCategories || [];
    if (current.includes(category)) {
      // Remove category
      setEnabledCategories(current.filter((c) => c !== category));
    } else {
      // Add category
      setEnabledCategories([...current, category]);
    }
  };

  const handleDifficultyToggle = (difficulty: Difficulty) => {
    const current = enabledDifficulties || [];
    if (current.includes(difficulty)) {
      // Remove difficulty
      setEnabledDifficulties(current.filter((d) => d !== difficulty));
    } else {
      // Add difficulty
      setEnabledDifficulties([...current, difficulty]);
    }
  };

  const handleSelectAllCategories = () => {
    setEnabledCategories(null); // null = all
  };

  const handleClearAllCategories = () => {
    setEnabledCategories([]);
  };

  const handleSelectAllDifficulties = () => {
    setEnabledDifficulties(null); // null = all
  };

  // Check if pack has update available (D-13, D-14)
  // Uses semver comparison between pack index version and downloaded version
  const checkHasUpdateAvailable = (pack: PackIndexEntry): boolean => {
    // If pack is not downloaded, no update available
    if (!downloadedPackIds.includes(pack.id)) {
      return false;
    }

    // Get downloaded version from loaded versions
    const downloadedVersion = downloadedPackVersions[pack.id];
    if (!downloadedVersion) {
      return false;
    }

    // Use semver comparison (D-14)
    return hasUpdateAvailable(pack.version, downloadedVersion);
  };

  if (isLoading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: theme.background?.val as string }]}>
        <ActivityIndicator size="large" color={theme.color?.val as string} />
      </View>
    );
  }

  const hasSelection = selectedPackIds.length > 0;

  return (
    <View style={[styles.container, { backgroundColor: theme.background?.val as string }]}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerSpacer} />
        <Text style={[styles.title, styles.headerTitle, { color: theme.color?.val as string }]}>
          {targetPlayer ? `Select Pack for ${targetPlayer.name}` : 'Select Question Pack'}
        </Text>
        {/* Always-available global refresh */}
        <Pressable
          style={styles.headerRefresh}
          onPress={handleReloadPacks}
          disabled={isReloadingPacks}
          accessibilityRole="button"
          accessibilityLabel="Reload packs"
        >
          {isReloadingPacks ? (
            <ActivityIndicator size="small" color={theme.color?.val as string} />
          ) : (
            <Text style={[styles.headerRefreshText, { color: theme.color?.val as string }]}>↻ Refresh</Text>
          )}
        </Pressable>
      </View>

      {/* Global update banner */}
      {hasPackUpdates && (
        <View style={styles.updateBanner} accessibilityRole="alert">
          <Text style={[styles.updateBannerText, { color: theme.color?.val as string }]}>
            {packUpdateSummary ?? 'New pack updates available'}
          </Text>
          <Pressable
            style={styles.updateBannerButton}
            onPress={handleReloadPacks}
            disabled={isReloadingPacks}
            accessibilityRole="button"
          >
            {isReloadingPacks ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.updateBannerButtonText}>Reload</Text>
            )}
          </Pressable>
        </View>
      )}

      {/* Download progress (D-10) */}
      {isDownloading && (
        <DownloadProgress
          packName={selectedPack?.name ?? 'Pack'}
          progress={downloadProgress}
          bytesWritten={downloadBytesWritten}
          bytesTotal={selectedPack?.size ?? 0}
        />
      )}

      {/* Collapsible filters (D-05, D-06) */}
      <Pressable style={styles.filtersToggle} onPress={toggleFilters}>
        <Text style={[styles.filtersToggleText, { color: theme.color?.val as string }]}>
          Filters {filtersExpanded ? '▲' : '▼'}
        </Text>
      </Pressable>
      {filtersExpanded && (
        <View>
          <CategoryFilter
            enabledCategories={enabledCategories}
            onToggle={handleCategoryToggle}
            onSelectAll={handleSelectAllCategories}
            onClearAll={handleClearAllCategories}
          />
          <DifficultyFilter
            enabledDifficulties={enabledDifficulties}
            onToggle={handleDifficultyToggle}
            onSelectAll={handleSelectAllDifficulties}
            onClearAll={() => setEnabledDifficulties([])}
          />
        </View>
      )}

      {/* Pack list (CONF-01) */}
      <FlatList
        data={availablePacks}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const isOffline = offlinePackIds.includes(item.id);
          // Web/PWA-only: packs are always "available" for selection (download is
          // optional, for offline use). The former native WatermelonDB download
          // status branch was removed in 24-01.
          const isDownloaded = true;
          const isSelected = selectedPackIds.includes(item.id);
          return (
            <View>
              <PackCard
                pack={item}
                isDownloaded={downloadedPackIds.includes(item.id)}
                hasUpdate={checkHasUpdateAvailable(item)}
                isActive={hasSelection ? isSelected : activePackId === item.id}
                onPress={
                  isDownloaded
                    ? () => togglePackSelection(item.id)
                    : () => handlePackPress(item)
                }
              />
              <View style={styles.webOfflineRow}>
                {isOffline ? (
                  <Text style={[styles.downloadedBadge, { color: theme.color?.val as string }]}>
                    Downloaded
                  </Text>
                ) : (
                  <Pressable
                    onPress={() => handleDownloadForOffline(item)}
                    disabled={isDownloading}
                    style={styles.downloadButton}
                  >
                    <Text style={[styles.downloadButtonText, { color: theme.color?.val as string }]}>
                      {isDownloading ? 'Downloading...' : 'Download for offline'}
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        }}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={[styles.emptyText, { color: theme.color?.val as string }]}>
            No packs available
          </Text>
        }
      />

      {/* Pack details modal (D-08, D-09) */}
      <PackDetailsModal
        visible={modalVisible}
        pack={selectedPack}
        isDownloaded={selectedPack ? downloadedPackIds.includes(selectedPack.id) : false}
        onClose={() => setModalVisible(false)}
        onDownload={undefined}
        onSelect={
          selectedPack
            ? () => handleSelectPack(selectedPack.id)
            : undefined
        }
      />

      {/* Saved Combos section — per-player mode only */}
      {targetPlayerId && savedCombos.length > 0 && (
        <View style={styles.comboSection}>
          <Text style={[styles.comboSectionHeader, { color: theme.color?.val as string }]}>
            Saved Combos
          </Text>
          {savedCombos.map((combo) => (
            <Pressable
              key={combo.id}
              style={[styles.footerButton, { backgroundColor: 'rgba(255, 255, 255, 0.2)' }]}
              onPress={() => handleSelectComboForPlayer(combo.id)}
            >
              <Text style={[styles.footerButtonText, { color: theme.color?.val as string }]}>
                {combo.name}
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      {/* Footer — in layout flow, no absolute positioning */}
      <View style={styles.footer}>
        {targetPlayerId && hasSelection ? (
          <>
            <Pressable
              style={[styles.playButton, { backgroundColor: 'rgba(255, 255, 255, 0.25)' }]}
              onPress={handleConfirmForPlayer}
            >
              <Text style={[styles.playButtonText, { color: theme.color?.val as string }]}>
                Use {selectedPackIds.length} pack{selectedPackIds.length !== 1 ? 's' : ''} for {targetPlayer?.name || 'Player'} →
              </Text>
            </Pressable>
            <Pressable style={styles.clearButton} onPress={() => setSelectedPackIds([])}>
              <Text style={[styles.clearButtonText, { color: theme.color?.val as string }]}>
                Clear selection
              </Text>
            </Pressable>
          </>
        ) : targetPlayerId ? (
          <Pressable
            style={[styles.footerButton, { backgroundColor: 'rgba(255, 255, 255, 0.2)' }]}
            onPress={() => router.back()}
          >
            <Text style={[styles.footerButtonText, { color: theme.color?.val as string }]}>
              Back
            </Text>
          </Pressable>
        ) : hasSelection ? (
          <>
            <Pressable
              style={[styles.playButton, { backgroundColor: 'rgba(255, 255, 255, 0.25)' }]}
              onPress={handlePlaySelected}
            >
              <Text style={[styles.playButtonText, { color: theme.color?.val as string }]}>
                Play with {selectedPackIds.length} pack{selectedPackIds.length !== 1 ? 's' : ''} →
              </Text>
            </Pressable>
            <Pressable style={styles.clearButton} onPress={() => setSelectedPackIds([])}>
              <Text style={[styles.clearButtonText, { color: theme.color?.val as string }]}>
                Clear selection
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            <Pressable
              style={[styles.footerButton, { backgroundColor: 'rgba(255, 255, 255, 0.2)' }]}
              onPress={() => router.push('/packs/combos')}
            >
              <Text style={[styles.footerButtonText, { color: theme.color?.val as string }]}>
                Manage Combos
              </Text>
            </Pressable>
            <Pressable
              style={[styles.footerButton, { backgroundColor: 'rgba(255, 255, 255, 0.2)' }]}
              onPress={() => router.replace('/')}
            >
              <Text style={[styles.footerButtonText, { color: theme.color?.val as string }]}>
                Home
              </Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  headerSpacer: {
    width: 84,
  },
  headerTitle: {
    flex: 1,
    paddingHorizontal: 4,
  },
  headerRefresh: {
    width: 84,
    alignItems: 'flex-end',
    paddingVertical: 8,
  },
  headerRefreshText: {
    fontSize: 13,
    opacity: 0.7,
  },
  updateBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 165, 0, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 165, 0, 0.6)',
    gap: 12,
  },
  updateBannerText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  updateBannerButton: {
    backgroundColor: '#ffa500',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    minWidth: 72,
    alignItems: 'center',
  },
  updateBannerButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    textAlign: 'center',
    padding: 20,
  },
  filtersToggle: {
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingVertical: 6,
    marginBottom: 4,
  },
  filtersToggleText: {
    fontSize: 13,
    opacity: 0.55,
    letterSpacing: 0.5,
  },
  list: {
    padding: 16,
    paddingBottom: 8,
  },
  emptyText: {
    fontSize: 16,
    textAlign: 'center',
    marginTop: 40,
    opacity: 0.7,
  },
  footer: {
    paddingHorizontal: 20,
    paddingBottom: 24,
    paddingTop: 8,
    gap: 10,
  },
  footerButton: {
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  footerButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  playButton: {
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  playButtonText: {
    fontSize: 17,
    fontWeight: '700',
  },
  clearButton: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  clearButtonText: {
    fontSize: 14,
    opacity: 0.6,
  },
  comboSection: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 4,
    gap: 8,
  },
  comboSectionHeader: {
    fontSize: 13,
    fontWeight: '600',
    opacity: 0.55,
    letterSpacing: 0.5,
  },
  webOfflineRow: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    alignItems: 'flex-start',
  },
  downloadButton: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  downloadButtonText: {
    fontSize: 13,
    opacity: 0.7,
    textDecorationLine: 'underline',
  },
  downloadedBadge: {
    fontSize: 12,
    opacity: 0.55,
    fontStyle: 'italic',
  },
});