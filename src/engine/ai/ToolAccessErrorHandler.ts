/**
 * Handles tool access errors and provides user-friendly responses
 */

export interface ToolAccessError {
  toolName: string;
  error: string;
  retryCount: number;
}

export class ToolAccessErrorHandler {
  static handleError(error: ToolAccessError): string {
    const { toolName, error: errorMsg, retryCount } = error;
    
    // Common error patterns
    if (errorMsg.includes('matching tool') || errorMsg.includes('tool after one retry')) {
      return `I couldn't access the ${toolName} tool. This might be due to:\n` +
             '• Network or permission issues\n' +
             '• Tool not available in current context\n' +
             '• Try again later or contact support';
    }
    
    if (errorMsg.includes('DL') || errorMsg.includes('download') || errorMsg.includes('assist')) {
      return `I can help you download and set up hardware backends:\n\n` +
             `**GPU Backend**: llama.rn with OpenCL support from GitHub\n` +
             `**NPU Backend**: Qualcomm Hexagon HTP builds\n` +
             `**CPU Backend**: Included by default (ARM NEON)\n\n` +
             `Visit "Hardware Backend Help" in Settings for more information.`;
    }
    
    if (retryCount > 1) {
      return `I tried accessing ${toolName} ${retryCount} times without success.\n` +
             'Please check:\n' +
             '• App permissions\n' +
             '• Internet connection\n' +
             '• Tool availability\n\n' +
             'If the issue persists, restart the app.';
    }
    
    return `Sorry, I couldn't access ${toolName}: ${errorMsg}. Please try again.`;
  }

  static formatDownloadHelp(modelName: string = ''): string {
    const base = `**Hardware Acceleration Setup**\n\n`;
    
    const content = modelName 
      ? `**Model: ${modelName}**\n\n` +
        `1. Visit GitHub: https://github.com/llama-cpp/llama.rn\n` +
        `2. Download GPU-enabled build\n` +
        `3. Replace current llama.rn library\n` +
        `4. Restart app to detect GPU\n\n` +
        `**Note**: Requires device OpenCL support and kernel permissions.`
      : `To enable GPU/NPU acceleration:\n\n` +
        `1. **Download backend libraries** from llama.cpp GitHub\n` +
        `2. **Build with OpenCL/Hexagon support**\n` +
        `3. **Replace native libraries** in android/app/src/main/jniLibs\n` +
        `4. **Rebuild APK** with hardware acceleration\n\n` +
        `This is for developers. End users need GPU-enabled APK from app developer.`;
    
    return base + content;
  }

  static getNetworkActivityError(): string {
    return `**Network Activity Measurement**\n\n` +
           `Network stats require Android kernel support:\n` +
           `• TrafficStats.getUidTxBytes() must return valid data\n` +
           `• Some devices return -1 (unsupported)\n` +
           `• Requires kernel with per-UID stats enabled\n\n` +
           `The feature is working if you see byte counts.\n` +
           `If not, your device kernel may not support this.`;
  }
}