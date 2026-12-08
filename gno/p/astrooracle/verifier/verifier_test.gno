package verifier

import (
	"strings"
	"testing"

	"gno.land/p/astrooracle/types"
)

const (
	testChainID   = "dev"
	testRealmPath = "gno.land/r/astrooracle/oracle"
	testFeedID    = "GNOT/USD"

	signer1Pub = "201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b"
	signer2Pub = "d9c6d49ecee2c8a5edcff5b59337c3ae04a64d85a0f70867b0689a5978d685d8"
	signer3Pub = "2ee0507e21ac34639f208eb866a6509fc41960f4aae0cbcbb27419b31bf53368"
	signer4Pub = "1adbd82ef26e7128a04350ca463ecb40bd1446b46017aaa0c31ccba4f741c4d1"
	signer5Pub = "bd190239d28daa03136a7240c785709b47b9730e0f9ae06c0203536c26f4e309"

	v1Obs1 = "150000000,1700000100,201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b,e1f698d2fdbe2b07b14f4522be3308b8448c61404219078652cc8df99aaba41af9eddfc0f32430bf24ef9370cd97cc4575f09ef21554c916358a8ee5fffdbc01"
	v1Obs2 = "151000000,1700000101,d9c6d49ecee2c8a5edcff5b59337c3ae04a64d85a0f70867b0689a5978d685d8,799e0fea022754fee686d15dff1f012b82a0c9f0a9e8010099844d5b016e06d2c2d6449eabdd5e1beb102e3119c16b7fa6f34aaf5b62717ea47334b07124c105"
	v1Obs3 = "152000000,1700000102,2ee0507e21ac34639f208eb866a6509fc41960f4aae0cbcbb27419b31bf53368,30c122d29479f835171fb25010ec23b256f6bf63381d7141026f254e435fe39a12995bec94f8b726b1395f5fcdb47929cd78ba120d94dc24f39731924063e10b"
	v1Obs4 = "150500000,1700000103,1adbd82ef26e7128a04350ca463ecb40bd1446b46017aaa0c31ccba4f741c4d1,94665e88ee8e5e138dc8c780ceb14bf71e2c8ca2766f2565f60aa9ccb367282f32147508db314993b9cf6477ba978bec8fa5f235aecf07518f9f4a1fedba3701"
	v1Obs5 = "500000000,1700000104,bd190239d28daa03136a7240c785709b47b9730e0f9ae06c0203536c26f4e309,d4d06c27ca6a94f57c54022e5799b43a24d8649bdfa3f5a40f7a80bfaa522f69c877da47cfb0393741707384b6c0054fffae7726fb8f9ab128527f9d9d864100"
)

func mustAdd(t *testing.T, err error) {
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func assertErr(t *testing.T, err error, want error) {
	if err == nil || !strings.Contains(err.Error(), want.Error()) {
		t.Fatalf("error = %v, want %v", err, want)
	}
}

func setupSet(t *testing.T) *SignerSet {
	s := NewSignerSet(3)
	mustAdd(t, s.AddSigner(signer1Pub, "signer-1"))
	mustAdd(t, s.AddSigner(signer2Pub, "signer-2"))
	mustAdd(t, s.AddSigner(signer3Pub, "signer-3"))
	mustAdd(t, s.AddSigner(signer4Pub, "signer-4"))
	return s
}

func TestVerifyAndAggregateQuorumAndOutlierMedian(t *testing.T) {
	s := setupSet(t)
	mustAdd(t, s.AddSigner(signer5Pub, "signer-5"))

	// Signer 5 reports an extreme outlier (500000000); median of {150M, 150.5M, 151M, 152M, 500M} = 151M
	obs, err := types.ParsePackedObservations(v1Obs1 + ";" + v1Obs2 + ";" + v1Obs3 + ";" + v1Obs4 + ";" + v1Obs5)
	mustAdd(t, err)

	res, err := s.VerifyAndAggregate(testChainID, testRealmPath, testFeedID, 8, obs, 1700000110, 60, 15, 30)
	mustAdd(t, err)
	if res.MedianPrice != 151000000 {
		t.Fatalf("MedianPrice = %d, want 151000000", res.MedianPrice)
	}
	if res.MedianTimestamp != 1700000102 {
		t.Fatalf("MedianTimestamp = %d, want 1700000102", res.MedianTimestamp)
	}
	if res.MinTimestamp != 1700000100 || res.MaxTimestamp != 1700000104 {
		t.Fatalf("timestamp range = [%d, %d]", res.MinTimestamp, res.MaxTimestamp)
	}
	if res.SignerCount != 5 {
		t.Fatalf("SignerCount = %d, want 5", res.SignerCount)
	}

	// Verify deterministic ordering of List()
	listed := s.List()
	if len(listed) != 5 {
		t.Fatalf("List len = %d, want 5", len(listed))
	}
	for i := 1; i < len(listed); i++ {
		if listed[i-1].PubKeyHex >= listed[i].PubKeyHex {
			t.Fatalf("List() not sorted: %s >= %s", listed[i-1].PubKeyHex, listed[i].PubKeyHex)
		}
	}
}

func TestVerifyRejectsSecurityViolations(t *testing.T) {
	s := setupSet(t)

	// 1. Insufficient quorum (2 < 3)
	obs2, err := types.ParsePackedObservations(v1Obs1 + ";" + v1Obs2)
	mustAdd(t, err)
	_, err = s.VerifyAndAggregate(testChainID, testRealmPath, testFeedID, 8, obs2, 1700000110, 60, 15, 30)
	assertErr(t, err, ErrInsufficientQuorum)

	// 2. Duplicate signer
	obsDup, err := types.ParsePackedObservations(v1Obs1 + ";" + v1Obs1 + ";" + v1Obs2)
	mustAdd(t, err)
	_, err = s.VerifyAndAggregate(testChainID, testRealmPath, testFeedID, 8, obsDup, 1700000110, 60, 15, 30)
	assertErr(t, err, ErrDuplicateSigner)

	// 3. Unauthorized signer (signer5 not added)
	obsUnauth, err := types.ParsePackedObservations(v1Obs1 + ";" + v1Obs2 + ";" + v1Obs5)
	mustAdd(t, err)
	_, err = s.VerifyAndAggregate(testChainID, testRealmPath, testFeedID, 8, obsUnauth, 1700000110, 60, 15, 30)
	assertErr(t, err, ErrUnauthorizedSigner)

	// 4. Invalid signature / tampered price
	obs3, err := types.ParsePackedObservations(v1Obs1 + ";" + v1Obs2 + ";" + v1Obs3)
	mustAdd(t, err)
	tampered := make([]types.SignedObservation, len(obs3))
	copy(tampered, obs3)
	tampered[0].Price = 150000001
	_, err = s.VerifyAndAggregate(testChainID, testRealmPath, testFeedID, 8, tampered, 1700000110, 60, 15, 30)
	assertErr(t, err, ErrInvalidSignature)

	// 5. Wrong chainID domain separation
	_, err = s.VerifyAndAggregate("gnoland-1", testRealmPath, testFeedID, 8, obs3, 1700000110, 60, 15, 30)
	assertErr(t, err, ErrInvalidSignature)

	// 6. Stale observation
	_, err = s.VerifyAndAggregate(testChainID, testRealmPath, testFeedID, 8, obs3, 1700000500, 60, 15, 30)
	assertErr(t, err, ErrStaleObservation)

	// 7. Future skew violation
	_, err = s.VerifyAndAggregate(testChainID, testRealmPath, testFeedID, 8, obs3, 1700000050, 60, 10, 30)
	assertErr(t, err, ErrFutureObservation)

	// 8. Timestamp spread violation (1700000102 - 1700000100 = 2 > 1)
	_, err = s.VerifyAndAggregate(testChainID, testRealmPath, testFeedID, 8, obs3, 1700000110, 60, 15, 1)
	assertErr(t, err, ErrTimestampSpread)
}

func TestSignerManagementGuards(t *testing.T) {
	s := NewSignerSet(2)
	mustAdd(t, s.AddSigner(signer1Pub, "s1"))
	mustAdd(t, s.AddSigner(signer2Pub, "s2"))

	err := s.RemoveSigner(signer2Pub)
	assertErr(t, err, ErrThresholdBelowCount)

	mustAdd(t, s.SetThreshold(1))
	mustAdd(t, s.RemoveSigner(signer2Pub))
	if s.Count() != 1 || s.HasSigner(signer2Pub) {
		t.Fatalf("expected signer2 removed, count=1")
	}
}
