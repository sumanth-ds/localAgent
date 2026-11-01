export function getGpuAvailabilityStatus(
  physicalGpuName: string | undefined,
  llmGpuBackendAvailable: boolean
): { label: string; description: string } {
  if (llmGpuBackendAvailable) {
    return {
      label: 'GPU runtime available',
      description: 'The app LLM runtime can offload model layers to a GPU.',
    };
  }
  if (physicalGpuName) {
    return {
      label: 'GPU present · CPU fallback',
      description: `${physicalGpuName} is detected on this device, but this app build has no GPU backend available for LLM inference. This model will run on CPU.`,
    };
  }
  return {
    label: 'GPU runtime unavailable',
    description: 'This app build has no GPU backend available for LLM inference. Physical GPU could not be identified; the model can still run on CPU.',
  };
}
