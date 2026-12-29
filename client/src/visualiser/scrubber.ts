/** The value the slider shows and steps from: tenths, with 0 and 100 kept for the very ends. */
export const shownProgress = (progress: number): number => {
  if (progress <= 0) return 0;
  if (progress >= 100) return 100;
  return Math.min(999, Math.max(1, Math.round(progress * 10))) / 10;
};

/** A press on the slider: the rail as it was then, and how far right of the thumb's middle it was, in pixels. */
export interface Grab {
  pointerId: number;
  left: number;
  width: number;
  offset: number;
}

type Press = { pointerId: number; clientX: number };

/** A press on the thumb, which showed `shown`, or on the rail (null), where the thumb comes to the pointer. */
export const grabAt = (
  { pointerId, clientX }: Press,
  { left, width }: { left: number; width: number },
  shown: number | null
): Grab => ({
  pointerId,
  left,
  width,
  offset: shown === null ? 0 : clientX - (left + (shown / 100) * width),
});

/** Where a drag puts the slider, in tenths: the thumb keeps its distance to the pointer and stops at the rail's ends. */
export const draggedTo = (grab: Grab, clientX: number): number => {
  const percent = ((clientX - grab.offset - grab.left) / grab.width) * 100;
  return Math.min(1000, Math.max(0, Math.round(percent * 10))) / 10;
};
