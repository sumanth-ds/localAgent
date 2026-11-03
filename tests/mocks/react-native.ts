export const Platform = {
  OS: 'android',
  select: <T>(obj: { [key: string]: T }): T => obj.android ?? obj.default,
};

export const NativeModules = {};
export const NativeEventEmitter = class {};

export default {
  Platform,
  NativeModules,
  NativeEventEmitter,
};
