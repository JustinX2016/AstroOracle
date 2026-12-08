# `@astrooracle/sdk`

Zero-dependency TypeScript Pull + Push client SDK for **AstroOracle** on **Gno.land** (`onyx-1` and local devnet).

## Usage (5-Line Atomic Pull + Lending Call)

```ts
import { AstroOracleClient } from "@astrooracle/sdk";

const oracle = AstroOracleClient.forOnyx({
  aggregatorUrl: "https://oracle-api.yourdomain.com",
});

// 1. Fetch fresh M-of-N bundle & execute any DeFi realm call atomically via Adena Wallet
const { txHash, bundle } = await oracle.executeWithPullViaAdena({
  caller: "g1youraddress...",
  pkgPath: oracle.config.vaultRealm!,
  func: "EvaluatePositionWithPull",
  args: ["GNOT/USD", "10000000000", "6", "18000000000", "300"],
  feedID: "GNOT/USD",
});

// 2. Or read on-chain state & TWAP directly from Gno RPC (no Aggregator needed)
const state = await oracle.getOnChainState();
```
