import type { Element, G } from '@svgdotjs/svg.js';
import { createPointerArrow } from '@/visualiser-src/linked-list-visualiser/data-structure/pointerMarkers';
import type { Spot } from './listArrows';
import ListAnimationProducer, { markerTranslate } from './ListAnimationProducer';

type GraphicalMarker = { group: G; spot: Spot };

/** A node with a marker: where it is, and the variables that point at it. */
export type PointedNode = { key: string; spot: Spot; names: string[] };

const markerAt = (spot: Spot): G => {
  const group = createPointerArrow();
  group.transform(markerTranslate(spot));
  return group;
};

const slide = (producer: ListAnimationProducer, { group, spot }: GraphicalMarker, to: Spot) => {
  if (spot.x !== to.x || spot.y !== to.y) producer.moveMarker(group, to);
};

/** The markers under the nodes that variables point at: one a node. */
export class GraphicalMarkers {
  private markers = new Map<string, GraphicalMarker>();

  /** The node each variable drawn pointed at, by name. */
  private nodeOf = new Map<string, string>();

  /** Plays from the markers drawn to one under each of `pointed`. Returns those to remove after. */
  public place(producer: ListAnimationProducer, pointed: readonly PointedNode[]): Element[] {
    const before = this.markers;
    const nodeBefore = this.nodeOf;
    const stillPointedAt = new Set(pointed.map(({ key }) => key));
    const freed = new Map([...before].filter(([key]) => !stillPointedAt.has(key)));
    this.markers = new Map();
    this.nodeOf = new Map(pointed.flatMap(({ key, names }) => names.map((name) => [name, key])));

    pointed.forEach(({ key, spot, names }) => {
      const own = before.get(key);
      if (own !== undefined) {
        slide(producer, own, spot);
        this.markers.set(key, { group: own.group, spot });
        return;
      }
      const cameFrom = names.flatMap((name) => nodeBefore.get(name) ?? []);
      const from = cameFrom.find((node) => freed.has(node)) ?? cameFrom[0];
      const start = from === undefined ? undefined : before.get(from);
      if (from === undefined || start === undefined) {
        const group = markerAt(spot);
        producer.showMarker(group);
        this.markers.set(key, { group, spot });
        return;
      }
      // The node it came from keeps its own marker while another variable points at it.
      const group = freed.get(from)?.group ?? markerAt(start.spot).opacity(1);
      freed.delete(from);
      slide(producer, { group, spot: start.spot }, spot);
      this.markers.set(key, { group, spot });
    });

    freed.forEach((marker, key) => {
      const joined = pointed.find(({ names }) =>
        names.some((name) => nodeBefore.get(name) === key)
      );
      if (joined === undefined) producer.hideMarker(marker.group);
      else slide(producer, marker, joined.spot);
    });
    return [...freed.values()].map(({ group }) => group);
  }

  public clear(): void {
    this.markers.forEach(({ group }) => group.remove());
    this.markers.clear();
    this.nodeOf.clear();
  }
}
