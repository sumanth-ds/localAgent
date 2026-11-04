import { useState, useRef, useCallback, useEffect } from 'react';
import {
  Animated,
  PanResponder,
  useWindowDimensions,
  type PanResponderInstance,
} from 'react-native';

export type MainTabType = 'chat' | 'voice' | 'settings';
export const TABS: MainTabType[] = ['chat', 'voice', 'settings'];

export interface UseSwipeNavigationOptions {
  initialTab?: MainTabType;
  keyboardVisible?: boolean;
}

export interface UseSwipeNavigationResult {
  activeTab: MainTabType;
  setActiveTab: (tab: MainTabType) => void;
  handleTabChange: (tab: MainTabType) => void;
  animateToTab: (index: number, velocity?: number) => void;
  translateX: Animated.Value;
  panResponder: PanResponderInstance;
  screenWidth: number;
}

export function useSwipeNavigation(options: UseSwipeNavigationOptions = {}): UseSwipeNavigationResult {
  const { initialTab = 'chat', keyboardVisible = false } = options;
  const { width: screenWidth } = useWindowDimensions();
  const [activeTab, setActiveTab] = useState<MainTabType>(initialTab);

  const activeTabIndexRef = useRef(TABS.indexOf(initialTab));
  const translateX = useRef(new Animated.Value(-activeTabIndexRef.current * screenWidth)).current;
  const panStartOffset = useRef(0);

  const keyboardVisibleRef = useRef(keyboardVisible);
  keyboardVisibleRef.current = keyboardVisible;

  const screenWidthRef = useRef(screenWidth);
  screenWidthRef.current = screenWidth;

  const animateToTab = useCallback(
    (index: number, velocity?: number) => {
      const clampedIndex = Math.max(0, Math.min(TABS.length - 1, index));
      activeTabIndexRef.current = clampedIndex;
      setActiveTab(TABS[clampedIndex]);

      Animated.spring(translateX, {
        toValue: -clampedIndex * screenWidthRef.current,
        velocity: velocity ? -velocity : undefined,
        tension: 68,
        friction: 12,
        useNativeDriver: true,
      }).start();
    },
    [translateX]
  );

  const handleTabChange = useCallback(
    (tab: MainTabType) => {
      const index = TABS.indexOf(tab);
      if (index !== -1) {
        animateToTab(index);
      }
    },
    [animateToTab]
  );

  useEffect(() => {
    const index = TABS.indexOf(activeTab);
    activeTabIndexRef.current = index;
    translateX.setValue(-index * screenWidth);
  }, [screenWidth]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        if (keyboardVisibleRef.current) return false;
        const { dx, dy } = gestureState;
        // Require clear horizontal intent: at least 18px horizontal and 1.6x vertical
        return Math.abs(dx) > 18 && Math.abs(dx) > Math.abs(dy) * 1.6;
      },
      onPanResponderGrant: () => {
        const width = screenWidthRef.current;
        panStartOffset.current = -activeTabIndexRef.current * width;
        translateX.stopAnimation();
      },
      onPanResponderMove: (_, gestureState) => {
        const width = screenWidthRef.current;
        let newOffset = panStartOffset.current + gestureState.dx;
        const maxOffset = 0;
        const minOffset = -(TABS.length - 1) * width;
        // Subtle resistance beyond boundaries
        if (newOffset > maxOffset) {
          newOffset = maxOffset + (newOffset - maxOffset) * 0.25;
        } else if (newOffset < minOffset) {
          newOffset = minOffset + (newOffset - minOffset) * 0.25;
        }
        translateX.setValue(newOffset);
      },
      onPanResponderRelease: (_, gestureState) => {
        if (keyboardVisibleRef.current) return;
        const width = screenWidthRef.current;
        const { dx, vx } = gestureState;
        const currentIndex = activeTabIndexRef.current;
        let targetIndex = currentIndex;

        if (dx < -width * 0.2 || (dx < -30 && vx < -0.35)) {
          // Swipe Left -> next tab
          if (currentIndex < TABS.length - 1) {
            targetIndex = currentIndex + 1;
          }
        } else if (dx > width * 0.2 || (dx > 30 && vx > 0.35)) {
          // Swipe Right -> previous tab
          if (currentIndex > 0) {
            targetIndex = currentIndex - 1;
          }
        }
        animateToTab(targetIndex, vx);
      },
      onPanResponderTerminate: () => {
        animateToTab(activeTabIndexRef.current);
      },
      onPanResponderTerminationRequest: () => false,
    })
  ).current;

  return {
    activeTab,
    setActiveTab,
    handleTabChange,
    animateToTab,
    translateX,
    panResponder,
    screenWidth,
  };
}
