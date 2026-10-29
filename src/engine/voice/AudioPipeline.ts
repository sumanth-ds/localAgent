import { useAudioVisualizerStore } from '../../state/useAudioVisualizerStore';
import ExpoVoiceService from '../../../modules/expo-voice-service/src';

export class AudioPipeline {
  private isCapturing = false;
  private simulatedInterval: NodeJS.Timeout | null = null;

  async startCapture(): Promise<boolean> {
    if (this.isCapturing) return true;
    this.isCapturing = true;

    if (ExpoVoiceService) {
      try {
        if (typeof (ExpoVoiceService as any).startVoiceCapture === 'function') {
          await (ExpoVoiceService as any).startVoiceCapture();
          return true;
        } else if (typeof ExpoVoiceService.startWakeWordDetection === 'function') {
          await ExpoVoiceService.startWakeWordDetection();
          return true;
        }
      } catch (e) {
        console.warn('Native voice capture failed, engaging simulation audio pipeline:', e);
      }
    }

    // High-frequency visualizer simulation
    this.simulatedInterval = setInterval(() => {
      if (!this.isCapturing) return;
      const rms = 0.3 + Math.random() * 0.45;
      useAudioVisualizerStore.getState().setAudioMetrics(rms);
    }, 80);

    return true;
  }

  stopCapture(): void {
    this.isCapturing = false;

    if (this.simulatedInterval) {
      clearInterval(this.simulatedInterval);
      this.simulatedInterval = null;
    }

    useAudioVisualizerStore.getState().setAudioMetrics(0.05);

    if (ExpoVoiceService) {
      try {
        if (typeof (ExpoVoiceService as any).stopVoiceCapture === 'function') {
          (ExpoVoiceService as any).stopVoiceCapture().catch(() => {});
        } else if (typeof ExpoVoiceService.stopWakeWordDetection === 'function') {
          ExpoVoiceService.stopWakeWordDetection().catch(() => {});
        }
      } catch (_) {}
    }
  }

  isActive(): boolean {
    return this.isCapturing;
  }
}
