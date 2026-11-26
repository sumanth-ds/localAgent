export type ExecutionMethod =
  | 'OFFICIAL_API'
  | 'ANDROID_INTENT'
  | 'DEEPLINK'
  | 'ACCESSIBILITY'
  | 'USER_MEDIATED_UI'
  | 'NATIVE_DEVICE_API';

export type NetworkRequirement =
  | 'LOCAL_ONLY'
  | 'DEVICE_NETWORK'
  | 'EXTERNAL_SERVICE';

export type DistributionProfile = 'play' | 'direct';

export type RiskTier =
  | 'TIER_1_READ'
  | 'TIER_2_REVERSIBLE'
  | 'TIER_3_EXTERNAL'
  | 'TIER_4_DESTRUCTIVE';

export interface ProposedAction {
  app: string;
  operation: string;
  target?: string;
  parameters: Record<string, unknown>;
  confidence: number;
  proposedMethod?: ExecutionMethod;
}

export interface AgentAction {
  actionId: string;
  app: string;
  packageName?: string;
  operation: string;
  target?: string;
  parameters: Record<string, unknown>;
  executionMethod: ExecutionMethod;
  networkRequirement: NetworkRequirement;
  riskTier: RiskTier;
  requiresPhysicalConfirmation: boolean;
  requiresBiometricAuth: boolean;
  isReversible: boolean;
}
