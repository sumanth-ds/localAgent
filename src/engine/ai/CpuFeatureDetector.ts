export function detectCpuVectorExtensions(cpuFeatures: string[]): string[] {
  const features = new Set(cpuFeatures.map((feature) => feature.toLowerCase()));
  const extensions: string[] = [];

  if (features.has('asimd') || features.has('neon')) extensions.push('ARM_NEON');
  if (features.has('fphp') || features.has('fp16')) extensions.push('FP16_VECTOR');
  if (features.has('asimddp') || features.has('dotprod')) extensions.push('ARM_DOTPROD');
  if (features.has('i8mm')) extensions.push('I8MM_MATRIX');

  return extensions;
}
