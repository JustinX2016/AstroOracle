package committee

import (
	"chain"
	"testing"
	"time"

	"gno.land/p/astrooracle/verifier_v3"
)

const (
	vecChainID   = "onyx-1"
	vecRealmPath = "gno.land/r/astrooracle/oracle_v3"
	vecTs        = int64(1797040000)
	vecNow       = int64(1797040010)
)

const vecBatch5Feeds3of5Ep6B64 = "AQEAAAAAAAAABgAAAABrHKeAAAUw3vmbIxSbwTuMYrdrxTKiYJawH61XvKMSb+F5qWRwzQABAAAAAAX8DwgIAAAAAAAAAAACAAAEQmTM3GAIAAAAAAAAAAADAAAAIbaagmAIAAAAAAAAAAAEAAAAAABEFbAIAAAAAAAAAAAFAAAAAAX2y2AIAAAAAAAAAADHAwAAhJY20Iuf2ZvoFDC9uDqoYFaEJ3sobb6Mc3k1b65mRZB1f5AqZ1jR+AQftPqdFZML/xEN+WRX3M76JRCMMZ+LDAABSKgXgLC2wB8k6hTEFJV0ENt64sIZgwD2dUM+FD4j+JBnctJx1JGn9zz56YTXu4PDwoQEZUv/K0j60T4dCDXuBQACY3IWxQcefTZqo/f67FjfflwU6g+61t58/426VGoDNemz2pIANKdrjFQWRz7GQEpIAJfXLye0akMq+/n+pjF/Cg"

const vecPull1From53of5Ep6B64 = "AQEAAAAAAAAABgAAAABrHKeAAAUw3vmbIxSbwTuMYrdrxTKiYJawH61XvKMSb+F5qWRwzQACAAAEQmTM3GAIAAAAAAAAAAABAAUDkBSLJS99hy3OhUNTZ+jFkOEWyt5WLVlDA/JF48QQxLpOF3uVoIRL67T7b1IEZ5ZLaDN1tnd9de76z+cMUZJx//HHBJo95hCG41fsWD0aias+wUdFr7sv0OtbKTmJ+gHkAMcDAACEljbQi5/Zm+gUML24OqhgVoQneyhtvoxzeTVvrmZFkHV/kCpnWNH4BB+0+p0Vkwv/EQ35ZFfczvolEIwxn4sMAAFIqBeAsLbAHyTqFMQUlXQQ23riwhmDAPZ1Qz4UPiP4kGdy0nHUkaf3PPnphNe7g8PChARlS/8rSPrRPh0INe4FAAJjchbFBx59Nmqj9/rsWN9+XBTqD7rW3nz/jbpUagM16bPakgA0p2uMVBZHPsZASkgAl9cvJ7RqQyr7+f6mMX8K"

var vecPubHexes = [5]string{
	"8a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5c",
	"8139770ea87d175f56a35466c34c7ecccb8d8a91b4ee37a25df60f5b8fc9b394",
	"ed4928c628d1c2c6eae90338905995612959273a5c63f93636c14614ac8737d1",
	"ca93ac1705187071d67b83c7ff0efe8108e8ec4530575d7726879333dbdabe7c",
	"6e7a1cdd29b0b78fd13af4c5598feff4ef2a97166e3ca6f2e4fbfccd80505bf1",
}

func resetCommitteeForTest(cur realm) {
	_ = cur
	admin = DefaultInitialAdmin
	pendingAdmin = ""
	guardian = DefaultInitialAdmin
	paused = false
	cm = verifier_v3.NewCommitteeManager(1)
	payoutAddrs = make(map[uint16]address)
}

func setCallerAndTime(caller address, chainID string, unixTs int64) {
	ctx := testing.GetContext()
	ctx.ChainID = chainID
	ctx.Time = time.Unix(unixTs, 0)
	ctx.OriginCaller = caller
	ctx.CurrentRealm = testing.NewUserRealm(caller)
	testing.SetContext(ctx)
}

func TestCommitteeAddSignersAndVerifyVectors(cur realm, t *testing.T) {
	resetCommitteeForTest(cur)
	setCallerAndTime(DefaultInitialAdmin, vecChainID, vecNow)

	payout0 := chain.PackageAddress("gno.land/r/test/payout0")
	payout1 := chain.PackageAddress("gno.land/r/test/payout1")
	for i, pkHex := range vecPubHexes {
		payout := payout0
		if i == 1 {
			payout = payout1
		}
		id := AddSigner(cross(cur), pkHex, "node-"+string(rune('0'+i)), "org-"+string(rune('a'+i)), "region-"+string(rune('0'+i)), payout)
		if int(id) != i {
			t.Fatalf("unexpected slot id %d want %d", id, i)
		}
	}
	// Epoch started at 1; 5 AddSigner calls advanced it to 6 -> matches vector epoch 6.
	if CurrentEpoch() != 6 {
		t.Fatalf("epoch mismatch: got %d want 6", CurrentEpoch())
	}

	batch, err := VerifyBatchBase64ForRealm(vecRealmPath, vecBatch5Feeds3of5Ep6B64, 60, 15)
	if err != nil {
		t.Fatalf("VerifyBatchBase64ForRealm failed: %v", err)
	}
	if len(batch.Feeds) != 5 || batch.Meta.SignerCount != 3 || batch.Meta.Timestamp != vecTs {
		t.Fatalf("unexpected verified batch: feeds=%d signers=%d ts=%d", len(batch.Feeds), batch.Meta.SignerCount, batch.Meta.Timestamp)
	}

	pull, err := VerifyPullBase64ForRealm(vecRealmPath, vecPull1From53of5Ep6B64, 60, 15)
	if err != nil {
		t.Fatalf("VerifyPullBase64ForRealm failed: %v", err)
	}
	if pull.Leaf.FeedID != 2 || pull.Leaf.Price != 4683205500000 {
		t.Fatalf("unexpected pull leaf: %+v", pull.Leaf)
	}

	payouts := ActivePayoutsForEpochMask(batch.Meta.CommitteeEpoch, batch.Meta.SignerMask)
	if len(payouts) != 3 {
		t.Fatalf("expected 3 payouts for 3 signers in mask, got %d", len(payouts))
	}

	// Pause blocks verification.
	Pause(cross(cur))
	if _, err := VerifyBatchBase64ForRealm(vecRealmPath, vecBatch5Feeds3of5Ep6B64, 60, 15); err != ErrPaused {
		t.Fatalf("expected ErrPaused, got %v", err)
	}
	Unpause(cross(cur))
}

func TestCommitteePreviousEpochAndConcentrationCaps(cur realm, t *testing.T) {
	resetCommitteeForTest(cur)
	setCallerAndTime(DefaultInitialAdmin, vecChainID, vecNow)

	for i := 0; i < 4; i++ {
		AddSigner(cross(cur), vecPubHexes[i], "node", "org-"+string(rune('a'+i)), "region-"+string(rune('a'+i)), "")
	}
	// ActiveCount = 4, Epoch = 5. Enable 25% org cap -> next signer with existing org fails.
	SetConcentrationCaps(cross(cur), 2500, 5000)
	revive(func() {
		AddSigner(cross(cur), vecPubHexes[4], "node4", "org-a", "region-e", "")
	})
	if ActiveCount() != 4 {
		t.Fatalf("expected active count to stay 4 after cap reject, got %d", ActiveCount())
	}

	// Distinct org passes and advances epoch to 6.
	AddSigner(cross(cur), vecPubHexes[4], "node4", "org-e", "region-e", "")
	if CurrentEpoch() != 6 || PreviousEpoch() != 5 {
		t.Fatalf("unexpected epochs cur=%d prev=%d", CurrentEpoch(), PreviousEpoch())
	}

	// Threshold bump moves epoch to 7 while epoch 6 remains buffered as PreviousEpoch.
	SetThreshold(cross(cur), 3)
	if CurrentEpoch() != 7 || PreviousEpoch() != 6 || GetThreshold() != 3 {
		t.Fatalf("unexpected post-threshold state cur=%d prev=%d thresh=%d", CurrentEpoch(), PreviousEpoch(), GetThreshold())
	}
	if _, err := VerifyBatchBase64ForRealm(vecRealmPath, vecBatch5Feeds3of5Ep6B64, 60, 15); err != nil {
		t.Fatalf("expected epoch 6 vector to verify from previous snapshot: %v", err)
	}
}
