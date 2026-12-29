import { PointerEvent, ReactNode, useRef } from 'react';
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from '@ui-sdk/react/slider';
import { usePlayback, usePlaybackSnapshot } from './playback';
import { draggedTo, grabAt, shownProgress, type Grab } from './scrubber';

export interface StepScrubberClasses {
  root?: string;
  control?: string;
  track?: string;
  indicator?: string;
  thumb?: string;
}

interface StepScrubberProps {
  classes: StepScrubberClasses;
  label?: string;
  thumb?: ReactNode;
}

const StepScrubber = ({ classes, label = 'Animation progress', thumb }: StepScrubberProps) => {
  const session = usePlayback();
  const progress = usePlaybackSnapshot((s) => s.progress);
  const duration = usePlaybackSnapshot((s) => s.duration);
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  /** The latest press; it counts only while the slider follows a drag. */
  const grabRef = useRef<Grab | null>(null);

  const press = (event: PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    const held = grabRef.current;
    // A second pointer does not take over the drag of the first.
    const busy =
      held !== null &&
      held.pointerId !== event.pointerId &&
      event.currentTarget.hasPointerCapture(held.pointerId);
    if (track === null || event.button !== 0 || busy) return;
    const onThumb = thumbRef.current?.contains(event.target as Node) === true;
    const shown = onThumb ? shownProgress(session.getSnapshot().progress) : null;
    grabRef.current = grabAt(event, track.getBoundingClientRect(), shown);
  };

  // The slider's own drag stops the pointer at the rail's ends, so a thumb held off its middle never
  // reached them, and it says nothing while its own value stays the same.
  const drag = (event: { pointerId: number; clientX: number }) => {
    const grab = grabRef.current;
    if (grab === null || grab.pointerId !== event.pointerId) return;
    const to = draggedTo(grab, event.clientX);
    if (to !== shownProgress(session.getSnapshot().progress)) session.seekToPercent(to);
  };

  return (
    <Slider
      className={classes.root}
      value={shownProgress(progress)}
      min={0}
      max={100}
      step={0.1}
      largeStep={10}
      disabled={duration === 0}
      format={(value: number) => `${Math.round(value)}%`}
      onValueChange={(value, details) => {
        if (details.reason === 'imperative') return;
        if (details.reason === 'drag') {
          details.cancel();
          if (details.event !== undefined) drag(details.event);
          return;
        }
        session.seekToPercent(Array.isArray(value) ? value[0] : value);
      }}
    >
      <SliderControl
        className={classes.control}
        onPointerDown={press}
        onPointerMove={(event) => {
          // The slider captures the pointer on the control for as long as a drag goes on.
          if (event.currentTarget.hasPointerCapture(event.pointerId)) drag(event);
        }}
      >
        <SliderTrack ref={trackRef} className={classes.track}>
          <SliderIndicator className={classes.indicator} />
          <SliderThumb ref={thumbRef} className={classes.thumb} aria-label={label}>
            {thumb}
          </SliderThumb>
        </SliderTrack>
      </SliderControl>
    </Slider>
  );
};

export default StepScrubber;
