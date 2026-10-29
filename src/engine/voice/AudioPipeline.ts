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
        await ExpoVoiceService.startVoiceCapture();
        return true;
      } catch (e) {
        console.warn('Native voice capture failed, engaging simulation audio pipeline:', e);
      }
    }

    // High-frequency visualizer simulation for Expo Go v58.0.5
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
      ExpoVoiceService.stopVoiceCapture().catch(() => {});
    }
  }

  isActive(): boolean {
    return this.isCapturing;
  }
}
