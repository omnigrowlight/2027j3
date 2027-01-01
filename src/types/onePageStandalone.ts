export type StandaloneTargetMode = 'subdomain' | 'custom_domain';

export type StandaloneDeployStatus = 'live' | 'staged' | 'rolled_back' | 'failed';

export interface StandaloneFileEntry {
  path: string;
  label: string;
  role: string;
  content: string;
}

export interface StandaloneAssetEntry {
  path: string;
  base64: string;
  mimeType: string;
}

export interface StandalonePreflightCheck {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

export interface StandaloneHealthCheck {
  checkedAt: string;
  url: string;
  ok: boolean;
  statusCode?: number;
  message: string;
}

export interface StandaloneDeploymentSummary {
  id: string;
  version: string;
  sequence: number;
  tenantId: string;
  tenantSlug: string;
  businessName: string;
  targetMode: StandaloneTargetMode;
  targetDomain: string;
  enhanceWebsiteId?: string;
  livePreviewPath: string;
  checksum: string;
  fileCount: number;
  assetCount: number;
  totalBytes: number;
  filePaths: string[];
  preflightChecks: StandalonePreflightCheck[];
  status: StandaloneDeployStatus;
  enhanceLinked: boolean;
  message: string;
  healthCheck?: StandaloneHealthCheck;
  note?: string;
  actorEmail: string;
  createdAt: string;
}

export interface DeployStandaloneInput {
  tenantSlug: string;
  businessName: string;
  targetMode: StandaloneTargetMode;
  targetDomain: string;
  enhanceWebsiteId?: string;
  files: Array<{ path: string; content: string }>;
  assets?: StandaloneAssetEntry[];
  note?: string;
  autoHealthCheck?: boolean;
}

export interface DeployStandaloneResponse {
  deployment: StandaloneDeploymentSummary;
  livePreviewUrl: string;
  message: string;
}

export interface StandaloneStatusResponse {
  configured: boolean;
  enabled: boolean;
  baseUrlHost: string;
  defaultSubdomainRoot: string;
  defaultServerIp: string;
  activeVersion?: string;
  livePreviewPath: string;
  enhanceSites: Array<{
    websiteId: string;
    domain: string;
    status?: string;
  }>;
  deployments: StandaloneDeploymentSummary[];
}
