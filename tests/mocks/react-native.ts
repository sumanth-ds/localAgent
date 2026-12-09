export const Platform = {
  OS: 'android',
  select: <T>(obj: { [key: string]: T }): T => obj.android ?? obj.default,
};

export const StyleSheet = {
  create: <T extends Record<string, any>>(styles: T): T => styles,
  flatten: (styles: any) => styles,
};

export const AppState = {
  currentState: 'active',
  addEventListener: () => ({ remove() {} }),
};

export const BackHandler = {
  addEventListener: () => ({ remove() {} }),
  exitApp: () => {},
};

export const AppRegistry = {
  registerComponent: () => {},
  runApplication: () => {},
};

export const PermissionsAndroid = {
  PERMISSIONS: {},
  check: async () => true,
  request: async () => 'granted',
  requestMultiple: async () => ({}),
  RESULTS: {
    GRANTED: 'granted',
    DENIED: 'denied',
    NEVER_ASK_AGAIN: 'never_ask_again',
  },
};

export const Linking = {
  openURL: async (_url: string) => true,
  canOpenURL: async (_url: string) => true,
  addEventListener: () => ({ remove() {} }),
  getInitialURL: async () => null,
};

export const NativeModules = {
  NativeUnimoduleProxy: {
    exportedMethods: {},
    viewManagersNames: [],
    modulesConstants: {},
  },
};

export const TurboModuleRegistry = {
  get: () => null,
};

type DeviceEventListener = (...args: any[]) => void;
const deviceEmitterListeners = new Map<string, Set<DeviceEventListener>>();

export const DeviceEventEmitter = {
  addListener: (event: string, callback: DeviceEventListener) => {
    if (!deviceEmitterListeners.has(event)) {
      deviceEmitterListeners.set(event, new Set());
    }
    deviceEmitterListeners.get(event)!.add(callback);
    return {
      remove() {
        deviceEmitterListeners.get(event)?.delete(callback);
      },
    };
  },
  emit: (event: string, ...args: any[]) => {
    deviceEmitterListeners.get(event)?.forEach((cb) => {
      try {
        cb(...args);
      } catch {}
    });
  },
  removeAllListeners: (event?: string) => {
    if (event) {
      deviceEmitterListeners.delete(event);
    } else {
      deviceEmitterListeners.clear();
    }
  },
};

export const NativeEventEmitter = class {
  addListener() {
    return { remove() {} };
  }
  removeListeners() {}
};

export default {
  Platform,
  StyleSheet,
  AppState,
  BackHandler,
  AppRegistry,
  PermissionsAndroid,
  Linking,
  NativeModules,
  TurboModuleRegistry,
  NativeEventEmitter,
  DeviceEventEmitter,
};
