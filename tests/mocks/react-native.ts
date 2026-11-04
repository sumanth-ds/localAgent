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
  NativeModules,
  TurboModuleRegistry,
  NativeEventEmitter,
};
