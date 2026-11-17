// Vitest mock setup for React Native & Expo runtime
(globalThis as any).__DEV__ = false;
(global as any).__DEV__ = false;
process.env.EXPO_OS = 'android';

if (typeof (globalThis as any).ErrorUtils === 'undefined') {
  (globalThis as any).ErrorUtils = {
    getGlobalHandler: () => () => {},
    setGlobalHandler: () => {},
  };
}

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
    modules: new Proxy(
      {
        ExpoAsset: {},
        ExpoApplication: {
          applicationId: 'com.localagent',
          applicationName: 'KVoice',
        },
        ExponentFileSystem: {
          getInfoAsync: async (uri: string) => ({
            exists: false,
            isDirectory: false,
            size: 0,
            uri,
          }),
          readAsStringAsync: async () => '',
          writeAsStringAsync: async () => {},
          deleteAsync: async () => {},
          makeDirectoryAsync: async () => {},
        },
        ExpoAgentTools: {
          executeTool: async (name: string, payload: string) => {
            const data = payload ? JSON.parse(payload) : {};
            if (name === 'toggle_torch') {
              return JSON.stringify({ torchEnabled: data.enabled ?? true, status: 'success' });
            }
            if (name === 'get_battery') {
              return JSON.stringify({ batteryLevel: 85, isCharging: false, status: 'success' });
            }
            if (name === 'direct_call_with_speaker') {
              return JSON.stringify({ status: 'CALL_INITIATED', message: 'Call initiated' });
            }
            if (name === 'send_sms_direct') {
              return JSON.stringify({ status: 'success', message: `SMS sent to ${data.phoneNumber || data.name || ''}` });
            }
            if (name === 'get_notifications') {
              return JSON.stringify({ isListenerConnected: false, notifications: [] });
            }
            return JSON.stringify({ status: 'success' });
          },
          encryptWithKeystore: (plaintext: string) => {
            const iv = Buffer.from('0123456789abcdef').toString('base64');
            const ciphertext = Buffer.from(plaintext, 'utf8').toString('base64');
            return JSON.stringify({ iv, ciphertext });
          },
          decryptWithKeystore: (iv: string, ciphertext: string) => {
            const plaintext = Buffer.from(ciphertext, 'base64').toString('utf8');
            return JSON.stringify({ success: true, plaintext });
          },
        },
        ExpoSecureStore: {
          getValueWithKeyAsync: async () => null,
          setValueWithKeyAsync: async () => true,
          deleteValueWithKeyAsync: async () => true,
        },
        FileSystem: {
          FileSystemFile: class MockFileSystemFile {},
          FileSystemDirectory: class MockFileSystemDirectory {},
        },
        ExpoCryptoAES: {
          EncryptionKey: class MockEncryptionKey {},
          CryptoKey: class MockCryptoKey {},
          SealedData: class MockSealedData {
            static fromParts() {
              return new MockSealedData();
            }
          },
        },
      },
      {
        get(target: any, prop: string) {
          if (prop in target) return target[prop];
          return {};
        },
      }
    ),
  };
}

if (typeof (globalThis as any).NativeModulesProxy === 'undefined') {
  (globalThis as any).NativeModulesProxy = {};
}
