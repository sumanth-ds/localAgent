import React, { createContext, useContext, type ComponentRef, type RefObject } from 'react';
import { type View } from 'react-native';

export type GlassBlurTargetRef = RefObject<ComponentRef<typeof View> | null>;

const GlassBackdropContext = createContext<GlassBlurTargetRef | undefined>(undefined);

export interface GlassBackdropProviderProps {
  blurTarget: GlassBlurTargetRef;
  children: React.ReactNode;
}

/**
 * Provides a shared Android `BlurTargetView` ref to descendant `GlassSurface`
 * instances so floating bars, composers, and cards can blur scrolling content
 * behind them without prop-drilling.
 */
export const GlassBackdropProvider: React.FC<GlassBackdropProviderProps> = ({
  blurTarget,
  children,
}) => (
  <GlassBackdropContext.Provider value={blurTarget}>
    {children}
  </GlassBackdropContext.Provider>
);

export function useGlassBackdrop(): GlassBlurTargetRef | undefined {
  return useContext(GlassBackdropContext);
}
