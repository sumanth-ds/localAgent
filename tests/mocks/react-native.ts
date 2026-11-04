export const Platform = {
  OS: 'android',
  select: <T>(obj: { [key: string]: T }): T => obj.android ?? obj.default,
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
  NativeModules,
  TurboModuleRegistry,
  NativeEventEmitter,
};
