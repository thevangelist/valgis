import { useState } from 'react';
import { createProfile, updateProfile, renameProfile, deleteProfile, loadProfiles, saveProfiles } from '../lib/astroProfile';
import type { ProfileError, ProfileResult, ProfileStore } from '../lib/astroProfile';

const MESSAGES: Record<ProfileError, string> = {
  empty: 'Give the profile a name.', 'too long': 'Name is too long.', exists: 'That name is already in use.',
  limit: 'Profile limit reached: delete one first.', missing: 'That profile no longer exists.',
};

// Profiles live in this browser only. `active` is the profile last applied or saved, so the UI can show unsaved changes.
export function useAstroProfiles() {
  const [store, setStore] = useState<ProfileStore>(loadProfiles);
  const [active, setActive] = useState<string | null>(null);
  const [error, setError] = useState('');

  const commit = (r: ProfileResult, nextActive?: string | null) => {
    if (!r.ok) { setError(MESSAGES[r.error]); return false; }
    if (!saveProfiles(r.store)) { setError('Browser storage is full or blocked; the profile was not saved.'); return false; }
    setStore(r.store); setError('');
    if (nextActive !== undefined) setActive(nextActive);
    return true;
  };

  return {
    store, active, error,
    select: (name: string | null) => { setActive(name); setError(''); },
    create: (name: string, query: string) => { const r = createProfile(store, name, query); return commit(r, r.ok ? r.name : undefined); },
    update: (name: string, query: string) => commit(updateProfile(store, name, query)),
    rename: (from: string, to: string) => { const r = renameProfile(store, from, to); return commit(r, r.ok && active === from ? r.name : undefined); },
    remove: (name: string) => commit(deleteProfile(store, name), active === name ? null : undefined),
    clear: () => commit({ ok: true, store: {} }, null),
  };
}
