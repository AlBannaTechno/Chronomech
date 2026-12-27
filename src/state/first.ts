import { create } from 'zustand';

/** Which of the first five machines is on show in the whole window. See `src/first`. */
export const useFirst = create<{ shown: string | null }>()(() => ({ shown: null }));
