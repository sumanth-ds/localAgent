const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');

module.exports = function withVoiceAgentService(config) {
  config = withAndroidManifest(config, async (config) => {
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

    const voiceServices = [
      {
        name: 'expo.modules.voiceservice.LocalAssistantVoiceInteractionService',
        permission: 'android.permission.BIND_VOICE_INTERACTION',
        action: 'android.service.voice.VoiceInteractionService',
        metaData: { name: 'android.voice_interaction', resource: '@xml/voice_interaction_service' },
      },
      {
        name: 'expo.modules.voiceservice.LocalAssistantSessionService',
        permission: 'android.permission.BIND_VOICE_INTERACTION',
        action: 'android.service.voice.VoiceInteractionSessionService',
      },
      {
        name: 'expo.modules.voiceservice.LocalAssistantRecognitionService',
        permission: 'android.permission.BIND_SPEECH_RECOGNITION_SERVICE',
        action: 'android.speech.RecognitionService',
      },
    ];

    voiceServices.forEach((definition) => {
      const found = application.service.some((service) => service.$['android:name'] === definition.name);
      if (found) return;
      const service = {
        $: {
          'android:name': definition.name,
          'android:permission': definition.permission,
          'android:exported': 'true',
        },
        'intent-filter': [{ action: [{ $: { 'android:name': definition.action } }] }],
      };
      if (definition.metaData) service['meta-data'] = [{ $: {
        'android:name': definition.metaData.name,
        'android:resource': definition.metaData.resource,
      } }];
      application.service.push(service);
    });

    return config;
  });

  return withDangerousMod(config, ['android', async (config) => {
    const fs = require('fs');
    const path = require('path');
    const resourceDirectory = path.join(config.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
    fs.mkdirSync(resourceDirectory, { recursive: true });
    fs.writeFileSync(path.join(resourceDirectory, 'voice_interaction_service.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<voice-interaction-service xmlns:android="http://schemas.android.com/apk/res/android"\n    android:sessionService="com.localagent/expo.modules.voiceservice.LocalAssistantSessionService"\n    android:recognitionService="com.localagent/expo.modules.voiceservice.LocalAssistantRecognitionService"\n    android:supportsAssist="false"\n    android:supportsLaunchVoiceAssistFromKeyguard="true" />\n`);
    return config;
  }]);
};
