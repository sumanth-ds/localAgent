const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Add gguf and onnx to asset extensions
config.resolver.assetExts.push('gguf', 'onnx', 'bin', 'wav');

module.exports = config;
