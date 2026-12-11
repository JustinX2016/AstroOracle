package verifier_v2

import (
	"testing"

	"gno.land/p/astrooracle/types_v2"
)

const (
	testChainID   = "dev"
	testRealmPath = "gno.land/r/astrooracle/oracle"
	testFeedID    = "GNOT/USD"

	signer1Pub = "201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b"
	signer2Pub = "d9c6d49ecee2c8a5edcff5b59337c3ae04a64d85a0f70867b0689a5978d685d8"
	signer3Pub = "2ee0507e21ac34639f208eb866a6509fc41960f4aae0cbcbb27419b31bf53368"

	v1Obs1 = "150000000,1700000100,201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b,e1f698d2fdbe2b07b14f4522be3308b8448c61404219078652cc8df99aaba41af9eddfc0f32430bf24ef9370cd97cc4575f09ef21554c916358a8ee5fffdbc01"
	v1Obs2 = "151000000,1700000101,d9c6d49ecee2c8a5edcff5b59337c3ae04a64d85a0f70867b0689a5978d685d8,799e0fea022754fee686d15dff1f012b82a0c9f0a9e8010099844d5b016e06d2c2d6449eabdd5e1beb102e3119c16b7fa6f34aaf5b62717ea47334b07124c105"
	v1Obs3 = "152000000,1700000102,2ee0507e21ac34639f208eb866a6509fc41960f4aae0cbcbb27419b31bf53368,30c122d29479f835171fb25010ec23b256f6bf63381d7141026f254e435fe39a12995bec94f8b726b1395f5fcdb47929cd78ba120d94dc24f39731924063e10b"
)

func TestVerifierV2DeepCopyListAndStrictMaxSpread(t *testing.T) {
	s := NewSignerSet(3)
	if err := s.AddSigner(signer1Pub, "signer-1"); err != nil {
		t.Fatal(err)
	}
	if err := s.AddSigner(signer2Pub, "signer-2"); err != nil {
		t.Fatal(err)
	}
	if err := s.AddSigner(signer3Pub, "signer-3"); err != nil {
		t.Fatal(err)
	}

	listed := s.List()
	listed[0].PubKey[0] ^= 0xff

	listedAgain := s.List()
	if listedAgain[0].PubKey[0] == listed[0].PubKey[0] {
		t.Fatalf("List() returned shallow PubKey slice backing internal state")
	}

	obs, err := types_v2.ParsePackedObservations(v1Obs1 + ";" + v1Obs2 + ";" + v1Obs3)
	if err != nil {
		t.Fatal(err)
	}

	if _, err := s.VerifyAndAggregate(testChainID, testRealmPath, testFeedID, 8, obs, 1700000110, 60, 15, 0); err != ErrInvalidMaxSpread {
		t.Fatalf("expected ErrInvalidMaxSpread when maxSpread <= 0, got %v", err)
	}

	res, err := s.VerifyAndAggregate(testChainID, testRealmPath, testFeedID, 8, obs, 1700000110, 60, 15, 30)
	if err != nil {
		t.Fatalf("VerifyAndAggregate err=%v", err)
	}
	if res.MedianPrice != 151000000 || len(res.Observations) != 3 {
		t.Fatalf("unexpected verified batch: %+v", res)
	}
}
