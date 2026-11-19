/**
 * Pure math helpers for swipe navigation.
 * RN-free: no React Native imports, no useState/useRef.
 * Can be tested independently and used by the PanResponder-based hook.
 *
 * All thresholds are expressed in pixel units (px).
 * Velocity is expected in px/s (pixels per second).
 */

/**
 * Determine if a horizontal drag constitutes a swipe gesture.
 *
 * @param dx horizontal displacement in pixels
 * @param dy vertical displacement in pixels
 * @param dxThreshold minimum horizontal displacement to consider (px)
 * @param dyRatio maximum vertical-to-horizontal ratio (dy/dx) for clear horizontal intent
 * @returns true if the movement should be treated as a horizontal swipe
 */
export function isHorizontalSwipe(
  dx: number,
  dy: number,
  dxThreshold = 18,
  dyRatio = 1.6,
): boolean {
  return Math.abs(dx) > dxThreshold && Math.abs(dx) > Math.abs(dy) * dyRatio;
}

/**
 * Determine the swipe direction and whether it crosses the activation threshold.
 *
 * @param dx horizontal displacement in pixels
 * @param dy vertical displacement in pixels
 * @param activationThreshold fraction of screen width that triggers tab change (0-1)
 * @param screenWidth current screen width in pixels
 * @returns { horizontal: true|false, direction: 'left'|'right'|'none', meetsThreshold: boolean }
 */
export function interpretSwipeGesture(
  dx: number,
  dy: number,
  activationThreshold = 0.2,
  screenWidth: number,
): { horizontal: boolean; direction: 'left' | 'right' | 'none'; meetsThreshold: boolean } {
  const meetsThreshold = Math.abs(dx) > screenWidth * activationThreshold;
  let direction: 'left' | 'right' | 'none' = 'none';

  if (dx < 0 && meetsThreshold) {
    direction = 'left';
  } else if (dx > 0 && meetsThreshold) {
    direction = 'right';
  }

  return { horizontal: true, direction, meetsThreshold };
}

/**
 * Compute the target tab index from a swipe gesture.
 *
 * @param currentIndex current tab index (0-based)
 * @param direction 'left' means next tab, 'right' means previous tab
 * @param tabCount total number of tabs
 * @returns clamped target index
 */
export function computeTargetIndex(
  currentIndex: number,
  direction: 'left' | 'right' | 'none',
  tabCount: number,
): number {
  if (direction === 'left') {
    return Math.min(currentIndex + 1, tabCount - 1);
  }
  if (direction === 'right') {
    return Math.max(currentIndex - 1, 0);
  }
  return currentIndex;
}

/**
 * Compute spring velocity multiplier for smoother tab transitions.
 * Takes the raw velocity from the gesture and normalizes it for the Animated.spring call.
 *
 * @param vx raw velocity from gesture (px/s or platform unit)
 * @param screenWidth screen width in pixels (for normalization)
 * @returns normalized velocity value suitable for Animated.spring
 */
export function computeSpringVelocity(vx: number, screenWidth: number): number {
  // Normalize: convert raw vx to a value that Animated.spring can use effectively.
  // The spring uses tension=68, friction=12 by default in the hook.
  // We map velocity to a reasonable range.
  const normalized = Math.abs(vx) / screenWidth; // ratio of screen width per second
  return normalized > 0 ? Math.sign(vx) * Math.min(normalized * 50, 1) : 0;
}

/**
 * Lower activation threshold for more sensitive swipe detection.
 * Returns a reduced threshold fraction (0-1) based on user preference or device type.
 *
 * @param baseThreshold default 0.2 (20% of screen width)
 * @param sensitivity 'high' | 'medium' | 'low' - reduces the threshold
 * @returns adjusted threshold fraction
 */
export function getSensitiveThreshold(baseThreshold = 0.2, sensitivity: 'high' | 'medium' | 'low' = 'medium'): number {
  const reductions = { high: 0.12, medium: 0.16, low: 0.2 };
  return reductions[sensitivity] || baseThreshold;
}