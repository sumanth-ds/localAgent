const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Add gguf and onnx to asset extensions
config.resolver.assetExts.push('gguf', 'onnx', 'bin', 'wav');

// react-native-sherpa-onnx's unused download helper imports optional peer
// @dr.pogodin/react-native-fs; stub it cleanly when absent.
const defaultResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === '@dr.pogodin/react-native-fs') {
    return { type: 'empty' };
  }
  if (defaultResolveRequest) {
    return defaultResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
