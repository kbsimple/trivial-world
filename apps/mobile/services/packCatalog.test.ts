import { describe, it, expect } from 'vitest';
import {
  catalogFingerprint,
  catalogsDiffer,
  findStaleOfflinePacks,
  detectPackUpdates,
} from './packCatalog';

const a = { id: 'a', checksum: 'aaa' };
const b = { id: 'b', checksum: 'bbb' };
const c = { id: 'c', checksum: 'ccc' };

describe('catalogFingerprint', () => {
  it('is independent of order', () => {
    expect(catalogFingerprint([a, b, c])).toBe(catalogFingerprint([c, a, b]));
  });

  it('changes when a checksum changes', () => {
    expect(catalogsDiffer([a, b], [a, { id: 'b', checksum: 'bbb2' }])).toBe(true);
  });

  it('is equal for identical catalogs', () => {
    expect(catalogsDiffer([a, b], [{ ...b }, { ...a }])).toBe(false);
  });
});

describe('findStaleOfflinePacks', () => {
  it('flags changed checksums and removed packs, ignores unknown checksums', () => {
    const result = findStaleOfflinePacks([a, b, { id: 'unknown', checksum: 'u' }], {
      a: 'old',
      b: 'bbb',
      gone: 'x',
      unknown: null,
    });
    expect(result.changed).toEqual(['a']);
    expect(result.removed).toEqual(['gone']);
  });
});

describe('detectPackUpdates', () => {
  it('returns no updates when identical and offline packs are current', () => {
    const s = detectPackUpdates([a, b], [b, a], { a: 'aaa' });
    expect(s.hasUpdates).toBe(false);
    expect(s.summary).toBeNull();
  });

  it('detects added packs with a count', () => {
    const s = detectPackUpdates([a], [a, b, c]);
    expect(s.hasUpdates).toBe(true);
    expect(s.newPackCount).toBe(2);
    expect(s.summary).toBe('2 new packs available');
  });

  it('uses singular wording for one new pack', () => {
    expect(detectPackUpdates([a], [a, b]).summary).toBe('1 new pack available');
  });

  it('detects removed packs', () => {
    const s = detectPackUpdates([a, b], [a]);
    expect(s.hasUpdates).toBe(true);
    expect(s.summary).toBe('Pack updates available');
  });

  it('detects changed checksums', () => {
    const s = detectPackUpdates([a, b], [a, { id: 'b', checksum: 'new' }]);
    expect(s.hasUpdates).toBe(true);
    expect(s.summary).toBe('Pack updates available');
  });

  it('detects stale offline pack checksums even when the catalog is unchanged', () => {
    const s = detectPackUpdates([a, b], [a, b], { b: 'older' });
    expect(s.hasUpdates).toBe(true);
    expect(s.summary).toBe('Updates available for downloaded packs');
  });

  it('detects offline packs removed from the catalog', () => {
    expect(detectPackUpdates([a], [a], { gone: 'x' }).hasUpdates).toBe(true);
  });

  it('does not compare an empty loaded catalog (initial load not finished)', () => {
    expect(detectPackUpdates([], [a, b]).hasUpdates).toBe(false);
  });
});
