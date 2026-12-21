// Distribui itens com horário sobreposto em faixas lado a lado, como no Google Agenda.

export interface TimelineBlock {
  topPx: number;
  bottomPx: number;
}

export interface PositionedTimelineBlock<TItem> {
  item: TItem;
  topPx: number;
  heightPx: number;
  lane: number;
  laneCount: number;
}

export function layoutTimelineBlocks<TItem>(
  items: TItem[],
  toBlock: (item: TItem) => TimelineBlock,
): PositionedTimelineBlock<TItem>[] {
  const blocks = items
    .map((item) => ({ item, ...toBlock(item) }))
    .sort((first, second) => first.topPx - second.topPx);
  const positioned: PositionedTimelineBlock<TItem>[] = [];
  let cluster: PositionedTimelineBlock<TItem>[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -Infinity;

  const closeCluster = () => {
    for (const block of cluster) block.laneCount = laneEnds.length;
    positioned.push(...cluster);
    cluster = [];
    laneEnds = [];
  };

  for (const { item, topPx, bottomPx } of blocks) {
    if (topPx >= clusterEnd) closeCluster();
    let lane = laneEnds.findIndex((laneEnd) => laneEnd <= topPx);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(bottomPx);
    } else {
      laneEnds[lane] = bottomPx;
    }
    clusterEnd = cluster.length === 0 ? bottomPx : Math.max(clusterEnd, bottomPx);
    cluster.push({ item, topPx, heightPx: bottomPx - topPx, lane, laneCount: 1 });
  }
  closeCluster();
  return positioned;
}
