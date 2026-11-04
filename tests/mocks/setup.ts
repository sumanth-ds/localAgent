// Vitest mock setup for React Native & Expo runtime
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
    modules: {},
  };
}

if (typeof (globalThis as any).NativeModulesProxy === 'undefined') {
  (globalThis as any).NativeModulesProxy = {};
}
