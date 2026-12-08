package main

import (
	"context"
	"crypto/ed25519"
	"errors"
	"flag"
	"fmt"
	"log"
	"math"
	"os/exec"
	"strings"
	"time"

	"github.com/astrooracle/offchain/pkg/fetcher"
	"github.com/astrooracle/offchain/pkg/protocol"
)

var testSignerSeeds = []string{
	"astrooracle-test-signer-00000001",
	"astrooracle-test-signer-00000002",
	"astrooracle-test-signer-00000003",
}

type feedSpec struct {
	ID            string
	FallbackFloat float64
}

var defaultFeedSpecs = []feedSpec{
	{ID: "GNOT/USD", FallbackFloat: 1.52},
	{ID: "BTC/USD", FallbackFloat: 96500.00},
	{ID: "ETH/USD", FallbackFloat: 3450.00},
	{ID: "USDC/USD", FallbackFloat: 1.00},
	{ID: "ATOM/USD", FallbackFloat: 6.85},
}

func main() {
	var (
		chainID          = flag.String("chain-id", "onyx-1", "Target Gno chain ID")
		realmPath        = flag.String("realm", "", "Oracle realm pkgpath (required)")
		vaultPath        = flag.String("vault", "", "Demo vault realm pkgpath (required if -eval-vault)")
		keyName          = flag.String("key", "astro_onyx", "gnokey key name")
		homeDir          = flag.String("home", "", "gnokey home directory")
		gnokeyBin        = flag.String("gnokey-bin", "gnokey", "Path to gnokey binary")
		remote           = flag.String("remote", "https://rpc.onyx.testnets.gno.land:443", "Gno RPC endpoint")
		gasFee           = flag.String("gas-fee", "1000000ugnot", "Transaction gas fee")
		gasWanted        = flag.String("gas-wanted", "180000000", "Transaction gas wanted for batch push")
		vaultGasWanted   = flag.String("vault-gas-wanted", "60000000", "Transaction gas wanted for demo_vault pull")
		maxDeposit       = flag.String("max-deposit", "5000000ugnot", "Storage max-deposit")
		password         = flag.String("password", "", "gnokey key password")
		useStdinPassword = flag.Bool("insecure-password-stdin", true, "Pass password via stdin")
		rounds           = flag.Int("rounds", 3, "Number of consecutive live price rounds to push")
		delay            = flag.Duration("delay", 8*time.Second, "Delay between on-chain transactions")
		evalVault        = flag.Bool("eval-vault", true, "Also execute demo_vault.EvaluatePositionWithPull after rounds")
	)
	flag.Parse()

	if *realmPath == "" {
		log.Fatal("-realm is required")
	}
	if *evalVault && *vaultPath == "" {
		log.Fatal("-vault is required when -eval-vault is true")
	}

	signers := make([]ed25519.PrivateKey, 0, len(testSignerSeeds))
	for _, seed := range testSignerSeeds {
		if len(seed) != ed25519.SeedSize {
			log.Fatalf("invalid seed length %d", len(seed))
		}
		signers = append(signers, ed25519.NewKeyFromSeed([]byte(seed)))
	}

	mf := fetcher.NewMultiFetcher(fetcher.DefaultConfig(), fetcher.DefaultPublicSources(4*time.Second)...)

	ctx := context.Background()
	basePrices := make(map[string]uint64, len(defaultFeedSpecs))
	for _, spec := range defaultFeedSpecs {
		fetchCtx, cancel := context.WithTimeout(ctx, 6*time.Second)
		medianPrice, fetchErr := mf.FetchMedian(fetchCtx, spec.ID)
		cancel()
		if fetchErr != nil || medianPrice == 0 {
			medianPrice = uint64(math.Round(spec.FallbackFloat * 1e8))
			log.Printf("[fetch] %-8s fallback = $%.4f (%d) (%v)", spec.ID, spec.FallbackFloat, medianPrice, fetchErr)
		} else {
			log.Printf("[fetch] %-8s live CEX median = $%.4f (%d)", spec.ID, float64(medianPrice)/1e8, medianPrice)
		}
		basePrices[spec.ID] = medianPrice
	}

	// Deterministic mild market drift across rounds (bps) + per-signer micro spread (bps)
	roundDriftBps := []int64{0, 18, -12, 25, -8}
	signerSpreadBps := []int64{-3, 0, 3}

	for r := 0; r < *rounds; r++ {
		if r > 0 {
			log.Printf("Waiting %s before round %d/%d...", *delay, r+1, *rounds)
			time.Sleep(*delay)
		}

		// Refresh live quotes for subsequent rounds where CEX quotes exist
		if r > 0 {
			for _, spec := range defaultFeedSpecs {
				fetchCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
				if p, ferr := mf.FetchMedian(fetchCtx, spec.ID); ferr == nil && p > 0 {
					basePrices[spec.ID] = p
				}
				cancel()
			}
		}

		now := time.Now().Unix()
		drift := roundDriftBps[r%len(roundDriftBps)]
		updates := make([]protocol.BatchFeedUpdate, 0, len(defaultFeedSpecs))

		for _, spec := range defaultFeedSpecs {
			roundBase := applyBps(basePrices[spec.ID], drift)
			if spec.ID == "USDC/USD" {
				// Keep stablecoin tight within ±1 bps
				roundBase = applyBps(basePrices[spec.ID], int64(r%2))
			}
			obsList := make([]protocol.SignedObservation, 0, len(signers))
			for sIdx, priv := range signers {
				sDrift := signerSpreadBps[sIdx%len(signerSpreadBps)]
				if spec.ID == "USDC/USD" {
					sDrift = 0
				}
				sPrice := applyBps(roundBase, sDrift)
				obs, serr := protocol.SignObservation(
					priv,
					*chainID,
					*realmPath,
					spec.ID,
					sPrice,
					protocol.DefaultDecimals,
					now,
				)
				if serr != nil {
					log.Fatalf("sign %s: %v", spec.ID, serr)
				}
				obsList = append(obsList, obs)
			}
			updates = append(updates, protocol.BatchFeedUpdate{
				FeedID:       spec.ID,
				Observations: obsList,
			})
		}

		packedBatch, err := protocol.PackBatch(updates)
		if err != nil {
			log.Fatalf("pack batch: %v", err)
		}

		log.Printf("==> Round %d/%d: pushing %d feeds x %d signers (timestamp=%d)...", r+1, *rounds, len(updates), len(signers), now)
		out, err := callWithRetry(
			ctx,
			*gnokeyBin,
			*homeDir,
			*keyName,
			*chainID,
			*remote,
			*realmPath,
			"UpdatePricesBatchPacked",
			[]string{packedBatch},
			*gasFee,
			*gasWanted,
			*maxDeposit,
			*password,
			*useStdinPassword,
		)
		if err != nil {
			log.Fatalf("round %d failed: %v", r+1, err)
		}
		log.Printf("Round %d/%d OK:\n%s", r+1, *rounds, out)
	}

	if *evalVault {
		log.Printf("Waiting %s before demo_vault.EvaluatePositionWithPull...", *delay)
		time.Sleep(*delay)

		gnotPrice := basePrices["GNOT/USD"]
		now := time.Now().Unix()
		obsList := make([]protocol.SignedObservation, 0, len(signers))
		for sIdx, priv := range signers {
			sPrice := applyBps(gnotPrice, signerSpreadBps[sIdx%len(signerSpreadBps)])
			obs, serr := protocol.SignObservation(
				priv,
				*chainID,
				*realmPath,
				"GNOT/USD",
				sPrice,
				protocol.DefaultDecimals,
				now,
			)
			if serr != nil {
				log.Fatalf("sign vault GNOT/USD: %v", serr)
			}
			obsList = append(obsList, obs)
		}
		packedObs, err := protocol.PackObservations(obsList)
		if err != nil {
			log.Fatalf("pack vault obs: %v", err)
		}

		// 10,000 GNOT (6 decimals = 10000000000) vs ~48% LTV debt (1e8 USD)
		collateralAmt := uint64(10_000_000_000)
		collateralValue1e8 := (collateralAmt / 1_000_000) * gnotPrice
		debtUSD1e8 := (collateralValue1e8 * 48) / 100
		if debtUSD1e8 == 0 {
			debtUSD1e8 = 100_000_000
		}
		log.Printf("==> Calling %s.EvaluatePositionWithPull (10,000 GNOT @ $%.4f = $%.2f vs $%.2f debt, maxAge=300s)...",
			*vaultPath, float64(gnotPrice)/1e8, float64(collateralValue1e8)/1e8, float64(debtUSD1e8)/1e8)
		out, err := callWithRetry(
			ctx,
			*gnokeyBin,
			*homeDir,
			*keyName,
			*chainID,
			*remote,
			*vaultPath,
			"EvaluatePositionWithPull",
			[]string{"GNOT/USD", fmt.Sprintf("%d", collateralAmt), "6", fmt.Sprintf("%d", debtUSD1e8), "300", packedObs},
			*gasFee,
			*vaultGasWanted,
			*maxDeposit,
			*password,
			*useStdinPassword,
		)
		if err != nil {
			log.Fatalf("EvaluatePositionWithPull failed: %v", err)
		}
		log.Printf("demo_vault.EvaluatePositionWithPull OK:\n%s", out)
	}
}

func applyBps(price uint64, bps int64) uint64 {
	if bps == 0 || price == 0 {
		return price
	}
	num := int64(price) * (10000 + bps)
	if num <= 0 {
		return 1
	}
	return uint64(num / 10000)
}

func callWithRetry(
	ctx context.Context,
	gnokeyBin, homeDir, keyName, chainID, remote, pkgPath, funcName string,
	fnArgs []string,
	gasFee, gasWanted, maxDeposit, password string,
	useStdin bool,
) (string, error) {
	args := []string{
		"maketx", "call",
		"-pkgpath", pkgPath,
		"-func", funcName,
		"-gas-fee", gasFee,
		"-gas-wanted", gasWanted,
		"-chainid", chainID,
		"-remote", remote,
	}
	if homeDir != "" {
		args = append(args, "-home", homeDir)
	}
	if maxDeposit != "" {
		args = append(args, "-max-deposit", maxDeposit)
	}
	if useStdin || password != "" {
		args = append(args, "-insecure-password-stdin=true")
	}
	for _, a := range fnArgs {
		args = append(args, "-args", a)
	}
	args = append(args, keyName)

	var lastErr error
	for attempt := 1; attempt <= 3; attempt++ {
		callCtx, cancel := context.WithTimeout(ctx, 45*time.Second)
		cmd := exec.CommandContext(callCtx, gnokeyBin, args...)
		if useStdin || password != "" {
			cmd.Stdin = strings.NewReader(password + "\n")
		}
		outBytes, err := cmd.CombinedOutput()
		cancel()
		out := strings.TrimSpace(string(outBytes))
		if err == nil {
			return out, nil
		}
		lastErr = fmt.Errorf("%w: %s", err, out)
		if attempt < 3 && isTransientRPC(out) {
			log.Printf("Transient RPC error on attempt %d/3, retrying in 5s: %s", attempt, out)
			time.Sleep(5 * time.Second)
			continue
		}
		return "", lastErr
	}
	return "", errors.New("exhausted retries")
}

func isTransientRPC(out string) bool {
	return strings.Contains(out, "unexpected node") ||
		strings.Contains(out, "GetBlockNode") ||
		strings.Contains(out, "invalid sequence") ||
		strings.Contains(out, "timeout") ||
		strings.Contains(out, "EOF")
}
