const HISTORY_DRAWER_EDGE_WIDTH = 32;
const HISTORY_DRAWER_OPEN_DISTANCE = 56;

export function isHistoryDrawerOpenSwipe(dx: number, dy: number, startX: number): boolean {
  return (
    startX <= HISTORY_DRAWER_EDGE_WIDTH &&
    dx >= HISTORY_DRAWER_OPEN_DISTANCE &&
    Math.abs(dx) > Math.abs(dy) * 1.5
  );
}
