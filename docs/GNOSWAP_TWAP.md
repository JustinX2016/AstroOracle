# GnoSwap CLMM TWAP Cross-Check Integration

`AstroOracle` includes a native **GnoSwap CLMM TWAP Adapter** ([gno/p/astrooracle/gnoswap_twap](../gno/p/astrooracle/gnoswap_twap)) designed directly against GnoSwap's pool realm (`gno.land/r/gnoswap/pool`) across **Gno.land Mainnet (`gnoland-1`)** and **Onyx Testnet (`onyx-1`)**.

## Live Pool Interface (`gno.land/r/gnoswap/pool`)

Inspected directly via `gnokey query vm/qfile gno.land/r/gnoswap/pool/oracle.gno`:

```go
OracleConsult(poolPath string, secondsAgo uint32) (meanTick int32, harmonicLiquidity string, err error)
```

## How `gnoswap_twap.Adapter` Works

1. Calls `OracleConsult(poolPath, uint32(windowSec))` for a registered pool (e.g. `ugnot:usdc:3000`).
2. Enforces `MinLiquidity` using unsigned arbitrary-length base-10 string comparison (`CmpUintDec`) so thin/manipulated pools do not cause false positives or overflow.
3. Converts `meanTick` in `[-887272, 887272]` to a `1e8` USD fixed-point price via normalized 64-bit `math/bits` scientific fixed-point arithmetic (`TickToPrice` — deterministic in GnoVM with zero `float64` and zero `math/big`).
4. Implements `oracle.TWAPSource` (`GetTWAP(feedID, windowSec) (uint64, bool)`): if candidate CEX median diverges beyond `maxDiffBps`, `oracle.UpdatePrice` rejects with `ErrTWAPDivergence`.

## Example Binding on Gno.land

```go
package my_governance_proposal

import (
    "gno.land/p/nym-astro000/astrooracle/gnoswap_twap"
    "gno.land/r/nym-astro000/astrooracle/oracle_v2"
    gsPool "gno.land/r/gnoswap/pool"
)

type livePoolReader struct{}

func (livePoolReader) OracleConsult(poolPath string, secondsAgo uint32) (int32, string, error) {
    return gsPool.OracleConsult(poolPath, secondsAgo)
}

func BindGnoSwapTWAP(cur realm, gnotUsdcPoolPath string) {
    adapter := gnoswap_twap.NewAdapter(livePoolReader{})
    if err := adapter.RegisterPool("GNOT/USD", gnoswap_twap.PoolConfig{
        PoolPath:       gnotUsdcPoolPath,
        Token0Decimals: 6, // ugnot
        Token1Decimals: 6, // usdc
        OutDecimals:    8,
        MinLiquidity:   "100000000000",
    }); err != nil {
        panic(err)
    }
    oracle_v2.SetTWAPSource(cross, "GNOT/USD", adapter, 600, 1000) // 10m TWAP, 10% max divergence
}
```
