// Type declarations for the esbuild-generated relayer bundle (see scripts/build-relayer.mjs).
export interface RelayerPushResult {
  status: "success" | "noop" | "skipped";
  reason?: string;
  txHash?: string;
  height?: string;
  gasUsed?: string;
  feedsPushed: string[];
  skippedFeeds?: Array<{ feedId: string; reason: string }>;
}

export interface RelayerRunOptions {
  executionId?: string;
  scheduledAt?: Date;
}

export declare function runOnyxHeartbeatPush(options?: RelayerRunOptions): Promise<RelayerPushResult>;
