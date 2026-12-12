package verifier_v3

import (
	"testing"

	"gno.land/p/astrooracle/types_v2"
)

func TestGasV2_1Feed_3Signers(t *testing.T) {
	obs, err := types_v2.ParsePackedObservations(vecV2OneFeedPacked)
	if err != nil {
		t.Fatal(err)
	}
	res, err := benchV2Set.VerifyAndAggregate(vecChainID, vecRealmPath, "ATOM/USD", 8, obs, vecNow, 60, 15, 30)
	if err != nil || res.SignerCount != 3 {
		t.Fatalf("v2 1-feed verify failed: err=%v res=%+v", err, res)
	}
}

func TestGasV2_5Feeds_3Signers(t *testing.T) {
	updates, err := types_v2.ParsePackedBatch(vecV2FiveFeedsBatch)
	if err != nil {
		t.Fatal(err)
	}
	for _, u := range updates {
		res, verr := benchV2Set.VerifyAndAggregate(vecChainID, vecRealmPath, u.FeedID, 8, u.Observations, vecNow, 60, 15, 30)
		if verr != nil || res.SignerCount != 3 {
			t.Fatalf("v2 batch feed %s verify failed: err=%v", u.FeedID, verr)
		}
	}
}

func TestGasV3_BatchRaw_5Feeds_3Signers(t *testing.T) {
	res, err := benchCM3of5.VerifyBatchEnvelope(vecChainID, vecRealmPath, benchV3Batch5Feeds3of5, vecNow, 60, 15)
	if err != nil || len(res.Feeds) != 5 || res.Meta.SignerCount != 3 {
		t.Fatalf("v3 raw batch 5-feed 3-signer failed: err=%v", err)
	}
}

func TestGasV3_BatchBase64_5Feeds_3Signers(t *testing.T) {
	res, err := benchCM3of5.VerifyBatchEnvelopeBase64(vecChainID, vecRealmPath, vecBatch5Feeds3of5Ep6B64, vecNow, 60, 15)
	if err != nil || len(res.Feeds) != 5 || res.Meta.SignerCount != 3 {
		t.Fatalf("v3 base64 batch 5-feed 3-signer failed: err=%v", err)
	}
}

func TestGasV3_BatchRaw_5Feeds_5of9Signers(t *testing.T) {
	res, err := benchCM5of9.VerifyBatchEnvelope(vecChainID, vecRealmPath, benchV3Batch5Feeds5of9, vecNow, 60, 15)
	if err != nil || len(res.Feeds) != 5 || res.Meta.SignerCount != 5 {
		t.Fatalf("v3 raw batch 5-feed 5-of-9 failed: err=%v", err)
	}
}

func TestGasV3_BatchRaw_20Feeds_9Signers(t *testing.T) {
	res, err := benchCM5of9.VerifyBatchEnvelope(vecChainID, vecRealmPath, benchV3Batch20Feeds9of9, vecNow, 60, 15)
	if err != nil || len(res.Feeds) != 20 || res.Meta.SignerCount != 9 {
		t.Fatalf("v3 raw batch 20-feed 9-signer failed: err=%v", err)
	}
}

func TestGasV3_PullRaw_1Feed_From5_3Signers(t *testing.T) {
	res, err := benchCM3of5.VerifyPullEnvelope(vecChainID, vecRealmPath, benchV3Pull1From5, vecNow, 60, 15)
	if err != nil || res.Leaf.FeedID != 2 || res.Meta.SignerCount != 3 {
		t.Fatalf("v3 raw pull 1-of-5 3-signer failed: err=%v", err)
	}
}

func TestGasV3_PullBase64_1Feed_From5_3Signers(t *testing.T) {
	res, err := benchCM3of5.VerifyPullEnvelopeBase64(vecChainID, vecRealmPath, vecPull1From53of5Ep6B64, vecNow, 60, 15)
	if err != nil || res.Leaf.FeedID != 2 || res.Meta.SignerCount != 3 {
		t.Fatalf("v3 base64 pull 1-of-5 3-signer failed: err=%v", err)
	}
}
