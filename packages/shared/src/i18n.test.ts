import { describe, expect, it } from 'vitest';
import { dictionaries } from './index.js';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof val === 'string') {
      out[path] = val;
    } else if (val && typeof val === 'object') {
      Object.assign(out, flattenKeys(val as Record<string, unknown>, path));
    }
  }
  return out;
}

describe('i18n full coverage (en, te, hi)', () => {
  it('has identical nested keys across English, Telugu, and Hindi with zero empty strings', () => {
    const enMap = flattenKeys(dictionaries.en as unknown as Record<string, unknown>);
    const teMap = flattenKeys(dictionaries.te as unknown as Record<string, unknown>);
    const hiMap = flattenKeys(dictionaries.hi as unknown as Record<string, unknown>);

    const enKeys = Object.keys(enMap).sort();
    expect(Object.keys(teMap).sort()).toEqual(enKeys);
    expect(Object.keys(hiMap).sort()).toEqual(enKeys);

    for (const k of enKeys) {
      expect(enMap[k]!.length).toBeGreaterThan(0);
      expect(teMap[k]!.length).toBeGreaterThan(0);
      expect(hiMap[k]!.length).toBeGreaterThan(0);
    }

    // Ensure Telugu & Hindi are actually translated (not copied verbatim from English).
    expect(teMap['home.heroTitle']).not.toBe(enMap['home.heroTitle']);
    expect(hiMap['home.heroTitle']).not.toBe(enMap['home.heroTitle']);
    expect(teMap['dashboard.title']).not.toBe(enMap['dashboard.title']);
    expect(hiMap['admin.title']).not.toBe(enMap['admin.title']);
  });
});

