import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getPlatformCapabilities,
  guardPlatformCapability,
  isCapabilitySupported,
  UNSUPPORTED_ON_PLATFORM,
} from '../src/engine/runtime/PlatformCapabilities';

test('Android enables core native capabilities and hides unimplemented multimodal tasks by default', () => {
  const caps = getPlatformCapabilities({ platform: 'android' });

  assert.equal(caps.overlayAssistant, true);
  assert.equal(caps.apkSelfUpdate, true);
  assert.equal(caps.directSms, true);
  assert.equal(caps.systemToggles, true);
  assert.equal(caps.localInference, true);
  assert.equal(caps.nativeVoiceService, true);
  assert.equal(caps.backgroundDownloads, true);
  assert.equal(caps.multimodalVision, false);
  assert.equal(caps.audioScribe, false);
});

test('iOS Phase 0 shell disables Android-only automation and unimplemented native bridges', () => {
  const caps = getPlatformCapabilities({ platform: 'ios' });

  assert.equal(caps.overlayAssistant, false);
  assert.equal(caps.apkSelfUpdate, false);
  assert.equal(caps.directSms, false);
  assert.equal(caps.systemToggles, false);
  assert.equal(caps.messageSheet, true);
  assert.equal(caps.localInference, false);
  assert.equal(caps.nativeVoiceService, false);
  assert.equal(caps.backgroundDownloads, false);
});

test('guardPlatformCapability returns UNSUPPORTED_ON_PLATFORM for unsupported actions', () => {
  const apkGuard = guardPlatformCapability('apkSelfUpdate', { platform: 'ios' });
  assert.equal(apkGuard.ok, false);
  if (!apkGuard.ok) {
    assert.equal(apkGuard.code, UNSUPPORTED_ON_PLATFORM);
    assert.equal(apkGuard.platform, 'ios');
    assert.equal(apkGuard.capability, 'apkSelfUpdate');
  }

  const overlayGuard = guardPlatformCapability('overlayAssistant', { platform: 'android' });
  assert.equal(overlayGuard.ok, true);
});

test('iOS native capabilities can be enabled incrementally as Phase 4 bridges land', () => {
  assert.equal(
    isCapabilitySupported('localInference', {
      platform: 'ios',
      iosNativeModulesReady: { localInference: true },
    }),
    true
  );

  assert.equal(
    isCapabilitySupported('multimodalVision', {
      platform: 'android',
      multimodalReady: { vision: true },
    }),
    true
  );
});
