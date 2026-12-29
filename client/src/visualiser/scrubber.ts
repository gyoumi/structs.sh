/** The value the slider shows and steps from: tenths, with 0 and 100 kept for the very ends. */
export const shownProgress = (progress: number): number => {
  if (progress <= 0) return 0;
  if (progress >= 100) return 100;
  return Math.min(999, Math.max(1, Math.round(progress * 10))) / 10;
};

/** The end of the run the pointer is at or past, or null between the rail's ends. */
export const endAt = (clientX: number, rail: { left: number; right: number }): 0 | 100 | null => {
  if (rail.right <= rail.left) return null;
  if (clientX >= rail.right) return 100;
  if (clientX <= rail.left) return 0;
  return null;
};
