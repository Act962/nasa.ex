interface OrderableTracking {
  id: string;
  position: number | null;
  createdAt: Date | string | number;
}

/** Ordem escolhida pela pessoa; o que ela nunca ordenou fica no fim, do mais antigo ao mais novo. */
export function compareTrackingOrder(first: OrderableTracking, second: OrderableTracking): number {
  const positionDifference = (first.position ?? Number.MAX_SAFE_INTEGER) - (second.position ?? Number.MAX_SAFE_INTEGER);
  if (positionDifference !== 0) return positionDifference;
  const createdAtDifference = new Date(first.createdAt).getTime() - new Date(second.createdAt).getTime();
  return createdAtDifference || first.id.localeCompare(second.id);
}
