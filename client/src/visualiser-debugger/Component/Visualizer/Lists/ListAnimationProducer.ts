import { Ease, type G, type Text } from '@svgdotjs/svg.js';
import LinkedListAnimationProducer from '@/visualiser-src/linked-list-visualiser/animation-producer/LinkedListAnimationProducer';
import type { Spot } from './listArrows';
import type { NameSpot } from './listNameSpots';

const POINTER_ARROW_CENTER_X = 25;
const POINTER_ARROW_TOP_OFFSET = 26;

export const markerTranslate = ({ x, y }: Spot) => ({
  translateX: x - POINTER_ARROW_CENTER_X,
  translateY: y + POINTER_ARROW_TOP_OFFSET,
  origin: [0, 0] as [number, number],
});

/** The linked-list page's motions, plus pointer markers and variable names (400 ms). */
export default class ListAnimationProducer extends LinkedListAnimationProducer {
  public showMarker(marker: G): void {
    this.addSequenceAnimation(marker.animate().attr({ opacity: 1 }));
  }

  public moveMarker(marker: G, spot: Spot): void {
    const start = marker.transform();
    const fromX = start.translateX ?? 0;
    const fromY = start.translateY ?? 0;
    const to = markerTranslate(spot);
    const ease = new Ease();
    this.addSequenceAnimation(
      marker.animate().during((pos: number) => {
        marker.transform({
          translateX: ease.step(fromX, to.translateX, pos),
          translateY: ease.step(fromY, to.translateY, pos),
          origin: [0, 0],
        });
      })
    );
  }

  public hideMarker(marker: G): void {
    this.addSequenceAnimation(marker.animate().attr({ opacity: 0 }));
  }

  public showName(name: Text): void {
    this.addSequenceAnimation(name.animate().attr({ opacity: 1 }));
  }

  public moveName(name: Text, { x, y }: NameSpot): void {
    this.addSequenceAnimation(name.animate().attr({ x, y }));
  }

  public hideName(name: Text): void {
    this.addSequenceAnimation(name.animate().attr({ opacity: 0 }));
  }
}
