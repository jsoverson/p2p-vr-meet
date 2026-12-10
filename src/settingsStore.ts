import { parseSettings, personalSubset, type Settings } from './core/settings';

const KEY = 'p2pvr.settings';

/** Personal settings from localStorage; room settings stay at defaults until slice 4/6 syncs them. */
export const loadSettings = (storage: Storage = localStorage): Settings => {
  try {
    return parseSettings(JSON.parse(storage.getItem(KEY) ?? 'null'));
  } catch {
    return parseSettings(null);
  }
};

export const saveSettings = (s: Settings, storage: Storage = localStorage): void =>
  storage.setItem(KEY, JSON.stringify(personalSubset(s)));
