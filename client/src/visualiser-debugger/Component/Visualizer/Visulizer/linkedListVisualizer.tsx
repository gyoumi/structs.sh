import { useMemo } from 'react';
import { INITIAL_GRAPH } from '../../../Types/frontendType';
import ListLayer from '../Lists/ListLayer';
import TreeLayer from '../Trees/TreeLayer';
import SvgComponent from './svgComponent';
import { viewCentre } from './viewCentre';
import { VisualizerComponent, VisualizerState } from './visualizer';

const LinkedList: VisualizerComponent = ({ graphState }: VisualizerState) => {
  const centerCoord = useMemo(() => viewCentre(graphState ?? INITIAL_GRAPH), [graphState]);

  return (
    <SvgComponent centerCoord={centerCoord}>
      <TreeLayer trees={graphState?.trees} />
      <ListLayer lists={graphState?.lists} />
    </SvgComponent>
  );
};

export default LinkedList;
