import { create } from 'zustand';

/** Whether the last save of the file tree to `localStorage` worked. */
type SaveStatus = { status: 'saved' | 'failed' };

export const useSaveStatusStore = create<SaveStatus>(() => ({ status: 'saved' }));
