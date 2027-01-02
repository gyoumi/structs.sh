import { HASH_TABLE_CAPACITY, isBucketList, isHashKeyList } from './shareEncoding';

/** A separate-chaining table: `chains[b]` is bucket `b`'s keys from the first node to the last. */
export interface ChainedTableState {
  strategy: 'chaining';
  chains: number[][];
}

/** Whether `state` is a chained table of 11 chains of integer keys. */
export const isChainedTableState = (state: unknown): state is ChainedTableState => {
  if (typeof state !== 'object' || state === null) return false;
  const { strategy, chains } = state as { strategy?: unknown; chains?: unknown };
  return strategy === 'chaining' && isBucketList(chains, isHashKeyList);
};

export const copyChains = (chains: readonly (readonly number[])[]): number[][] =>
  chains.map((chain) => [...chain]);

export const emptyChains = (): number[][] => Array.from({ length: HASH_TABLE_CAPACITY }, () => []);
