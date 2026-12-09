/**
 * @file index.ts
 * Application Layer barrel for settings feature domain logic and hooks.
 * Presentation screens are decoupled and located exclusively in src/presentation/screens/settings.
 */

export * from './hooks/useLLMModelManagement';
export * from './hooks/useHardwareBackends';
export * from './hooks/useAboutSettings';
export * from './hooks/useAppUpdate';
