globalThis.__DEV__ = false;
global.__DEV__ = false;
process.env.EXPO_OS = 'android';

const path = require('path');
require('./setup.cjs');

const Module = require('module');
const orig = Module.prototype.require;
Module.prototype.require = function(id) {
  if (id === 'react-native') {
    return require(path.resolve(__dirname, 'react-native.ts'));
  }
  if (id === 'expo-file-system/legacy') {
    return require(path.resolve(__dirname, 'expo-file-system-legacy.ts'));
  }
  if (id === 'expo-file-system') {
    return require(path.resolve(__dirname, 'expo-file-system.ts'));
  }
  return orig.apply(this, arguments);
};
