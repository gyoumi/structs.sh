import { G, SVG, Svg, Text } from '@svgdotjs/svg.js';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import { getCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import currTextPath from '../assets/currTextPath';
import prevTextPath from '../assets/prevTextPath';

const POINTER_ARROW_PATH = 'M18 27L25 1L32 27L25 23L18 27Z';

const pointerLabelFont = () => ({
  family: canvasTheme.fontFamily,
  size: 18,
  weight: 600,
  anchor: 'middle',
});

const addPointerArrow = (group: G, variant: 'curr' | 'prev') => {
  const path = group.path(POINTER_ARROW_PATH);
  if (variant === 'curr') {
    return path
      .fill(canvasTheme.currFill)
      .stroke({ color: canvasTheme.currStroke, width: 2, linejoin: 'round' });
  }
  return path
    .fill({ color: canvasTheme.prevFill, opacity: 0.65 })
    .stroke({ color: canvasTheme.prevStroke, width: 2, linejoin: 'round' });
};

const addPointerLabel = (group: G, text: string, glyphPath: string) => {
  if (!canvasTheme.textPointerLabels) {
    group.path(glyphPath).fill(canvasTheme.pointerLabelColor);
    return;
  }
  group
    .plain(text)
    .font(pointerLabelFont())
    .attr({ x: 25, y: 48 })
    .fill(canvasTheme.pointerLabelColor);
};

export const createPointerArrow = (): G => {
  const canvas = SVG(getCanvasTarget().canvas) as Svg;
  const group = canvas.group().opacity(0).attr('data-pointer-marker', 'true');
  addPointerArrow(group, 'curr');
  return group;
};

export const createPointerLabel = (name: string): Text =>
  (SVG(getCanvasTarget().canvas) as Svg)
    .plain(name)
    .font(pointerLabelFont())
    .fill(canvasTheme.pointerLabelColor)
    .opacity(0);

export const drawPointerMarkers = (): void => {
  const canvas = SVG(getCanvasTarget().canvas) as Svg;
  const currGroup = canvas.group().opacity(0).id('current');
  addPointerArrow(currGroup, 'curr');
  addPointerLabel(currGroup, 'curr', currTextPath);
  const prevGroup = canvas.group().opacity(0).id('prev');
  addPointerArrow(prevGroup, 'prev');
  addPointerLabel(prevGroup, 'prev', prevTextPath);
};
