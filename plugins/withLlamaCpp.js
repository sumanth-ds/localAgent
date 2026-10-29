const { withAppBuildGradle } = require('@expo/config-plugins');

module.exports = function withLlamaCpp(config) {
  return withAppBuildGradle(config, (config) => {
    const buildGradle = config.modResults.contents;
    
    // Ensure ndk filters include arm64-v8a
    if (!buildGradle.includes('abiFilters "arm64-v8a"')) {
      const ndkBlock = `
        ndk {
            abiFilters "arm64-v8a"
        }
      `;
      config.modResults.contents = buildGradle.replace(
        /defaultConfig\s*\{/,
        `defaultConfig {\n${ndkBlock}`
      );
    }
    
    return config;
  });
};
