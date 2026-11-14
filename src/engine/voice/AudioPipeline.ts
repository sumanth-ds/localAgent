import { useAudioVisualizerStore } from '../../state/useAudioVisualizerStore';

export class AudioPipeline {
  private isCapturing = false;
  private simulatedInterval: ReturnType<typeof setInterval> | null = null;

  async startCapture(): Promise<boolean> {
    if (this.isCapturing) return true;
    this.isCapturing = true;

    // High-frequency visualizer audio metrics feed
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
  }

  isActive(): boolean {
    return this.isCapturing;
  }
}
