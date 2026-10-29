const { withAndroidManifest } = require('@expo/config-plugins');

module.exports = function withVoiceAgentService(config) {
  return withAndroidManifest(config, async (config) => {
    const manifest = config.modResults.manifest;
    const application = manifest.application[0];
    
    application.service = application.service || [];
    
    // Register persistent VoiceForegroundService
    const serviceName = 'expo.modules.voiceservice.VoiceForegroundService';
    const exists = application.service.some(s => s.$['android:name'] === serviceName);
    
    if (!exists) {
      application.service.push({
        $: {
          'android:name': serviceName,
          'android:foregroundServiceType': 'microphone',
          'android:exported': 'false',
        },
      });
    }

    return config;
  });
};
