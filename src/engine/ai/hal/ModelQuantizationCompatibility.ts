import type { AcceleratorType, ChipsetVendor } from './IInferenceBackend';

export interface QuantizationCompatibilityReport {
  isFullySupported: boolean;
  hasHardwareAcceleration: boolean;
  optimalQuantization: string;
  kernelCoveragePercent: number;
  operatorFallbackRisk: 'NONE' | 'LOW' | 'HIGH';
  recommendation: string;
}

export interface CompatibilityCheckParams {
  modelId: string;
  quantization: string;
  accelerator: AcceleratorType;
  vendor: ChipsetVendor;
  runtime: string;
}

export class ModelQuantizationCompatibility {
  /**
   * Verifies the equation:
   * MODEL + QUANTIZATION + OPERATOR SUPPORT + RUNTIME + CHIPSET = ACTUAL ACCELERATION
   */
  static evaluateCompatibility(params: CompatibilityCheckParams): QuantizationCompatibilityReport {
    const quantUpper = params.quantization.toUpperCase();
    const isQwenSmall = params.modelId.toLowerCase().includes('qwen') &&
      (params.modelId.includes('0.5b') || params.modelId.includes('0.6b') || params.modelId.includes('1.7b'));

    // 1. Qualcomm Hexagon NPU Evaluation
    if (params.accelerator === 'NPU' && params.vendor === 'Qualcomm') {
      if (quantUpper === 'Q4_0' || quantUpper === 'INT4') {
        return {
          isFullySupported: true,
          hasHardwareAcceleration: true,
          optimalQuantization: 'Q4_0',
          kernelCoveragePercent: 100,
          operatorFallbackRisk: 'NONE',
          recommendation: 'Optimal: Q4_0 has broad Hexagon Tensor Processor (HTP) kernel coverage in GenieX/QNN.',
        };
      }
      if (quantUpper.includes('K_M') || quantUpper === 'Q8_0' || quantUpper === 'F16') {
        return {
          isFullySupported: false,
          hasHardwareAcceleration: true,
          optimalQuantization: 'Q4_0',
          kernelCoveragePercent: 65,
          operatorFallbackRisk: 'HIGH',
          recommendation: `Warning: ${params.quantization} lacks full Hexagon HTP kernel support. May cause CPU fallback for unsupported operators. Convert to Q4_0 for peak NPU speed.`,
        };
      }
    }

    // 2. MediaTek NeuroPilot NPU Evaluation
    if (params.accelerator === 'NPU' && params.vendor === 'MediaTek') {
      if (quantUpper === 'Q4_0' || quantUpper === 'INT4' || quantUpper === 'INT8') {
        return {
          isFullySupported: true,
          hasHardwareAcceleration: true,
          optimalQuantization: 'Q4_0',
          kernelCoveragePercent: 95,
          operatorFallbackRisk: 'LOW',
          recommendation: 'Optimal: MediaTek NeuroPilot LiteRT delegate executes 4-bit/8-bit tensors on MDLA/APU cores.',
        };
      }
    }

    // 3. Mobile GPU (OpenCL / Vulkan) Evaluation
    if (params.accelerator === 'GPU') {
      const isSupportedQuant = ['Q4_0', 'Q4_K_M', 'Q5_K_M', 'Q8_0', 'F16'].includes(quantUpper);
      return {
        isFullySupported: isSupportedQuant,
        hasHardwareAcceleration: isSupportedQuant,
        optimalQuantization: 'Q4_0',
        kernelCoveragePercent: isSupportedQuant ? 90 : 50,
        operatorFallbackRisk: isSupportedQuant ? 'LOW' : 'HIGH',
        recommendation: isSupportedQuant
          ? `GPU acceleration enabled via ${params.runtime}. Ensure buffer synchronization is tuned for small models.`
          : `Quantization ${params.quantization} may trigger shader compilation overhead or CPU fallback on GPU.`,
      };
    }

    // 4. CPU Engine (ARM NEON / Qualcomm QMX) Evaluation
    return {
      isFullySupported: true,
      hasHardwareAcceleration: false, // Standard CPU vectorization (NEON/QMX)
      optimalQuantization: 'Q4_K_M',
      kernelCoveragePercent: 100,
      operatorFallbackRisk: 'NONE',
      recommendation: 'CPU inference provides 100% operator coverage with zero accelerator initialization overhead.',
    };
  }
}
