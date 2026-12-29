import { ReactNode, useRef } from 'react';
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from '@ui-sdk/react/slider';
import { usePlayback, usePlaybackSnapshot } from './playback';
import { endAt, shownProgress } from './scrubber';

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

  /** The end of the run a pointer is at or past on the rail, or null. */
  const railEnd = (clientX: number): 0 | 100 | null => {
    const track = trackRef.current;
    return track === null ? null : endAt(clientX, track.getBoundingClientRect());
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
        // A drag at or past an end is the end's (onPointerMove), however the thumb was grabbed.
        if (
          details.reason === 'drag' &&
          details.event !== undefined &&
          railEnd(details.event.clientX) !== null
        )
          return;
        session.seekToPercent(Array.isArray(value) ? value[0] : value);
      }}
    >
      <SliderControl
        className={classes.control}
        onPointerMove={(event) => {
          // The slider captures the pointer on the control for as long as a drag goes on.
          if (duration === 0 || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const end = railEnd(event.clientX);
          if (end !== null && session.getSnapshot().progress !== end) session.seekToPercent(end);
        }}
      >
        <SliderTrack ref={trackRef} className={classes.track}>
          <SliderIndicator className={classes.indicator} />
          <SliderThumb className={classes.thumb} aria-label={label}>
            {thumb}
          </SliderThumb>
        </SliderTrack>
      </SliderControl>
    </Slider>
  );
};

export default StepScrubber;
