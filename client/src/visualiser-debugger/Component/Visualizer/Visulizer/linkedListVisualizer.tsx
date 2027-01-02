import { useMemo } from 'react';
import { INITIAL_GRAPH } from '../../../Types/frontendType';
import ListLayer from '../Lists/ListLayer';
import TreeLayer from '../Trees/TreeLayer';
import { drawnArea } from './drawnArea';
import SvgComponent from './svgComponent';
import { VisualizerComponent, VisualizerState } from './visualizer';

const LinkedList: VisualizerComponent = ({ graphState }: VisualizerState) => {
  const area = useMemo(() => drawnArea(graphState ?? INITIAL_GRAPH), [graphState]);

  return (
    <SvgComponent area={area}>
      <TreeLayer trees={graphState?.trees} />
      <ListLayer lists={graphState?.lists} />
    </SvgComponent>
  );
};

export default LinkedList;
