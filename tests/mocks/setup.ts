// Vitest mock setup for React Native & Expo runtime
(globalThis as any).__DEV__ = false;
(global as any).__DEV__ = false;
process.env.EXPO_OS = 'android';

if (typeof (globalThis as any).expo === 'undefined') {
  class MockEventEmitter {
    addListener() {
      return { remove() {} };
    }
    removeAllListeners() {}
    emit() {}
  }
  class MockNativeModule {}
  class MockSharedObject {}
  class MockSharedRef {}

  (globalThis as any).expo = {
    EventEmitter: MockEventEmitter,
    NativeModule: MockNativeModule,
    SharedObject: MockSharedObject,
    SharedRef: MockSharedRef,
    modules: {
      ExpoAsset: {},
      ExpoSecureStore: {
        getValueWithKeyAsync: async () => null,
        setValueWithKeyAsync: async () => true,
        deleteValueWithKeyAsync: async () => true,
      },
    },
  };
}

if (typeof (globalThis as any).NativeModulesProxy === 'undefined') {
  (globalThis as any).NativeModulesProxy = {};
}
