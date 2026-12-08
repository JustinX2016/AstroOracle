package bolt

import (
	"chain"
	"strings"
	"testing"
	"time"

	"gno.land/r/astrooracle/oracle"
)

const (
	s1Pub = "201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b"
	s2Pub = "d9c6d49ecee2c8a5edcff5b59337c3ae04a64d85a0f70867b0689a5978d685d8"
	s3Pub = "2ee0507e21ac34639f208eb866a6509fc41960f4aae0cbcbb27419b31bf53368"

	v1Gnot1 = "150000000,1700000100,201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b,e1f698d2fdbe2b07b14f4522be3308b8448c61404219078652cc8df99aaba41af9eddfc0f32430bf24ef9370cd97cc4575f09ef21554c916358a8ee5fffdbc01"
	v1Gnot2 = "151000000,1700000101,d9c6d49ecee2c8a5edcff5b59337c3ae04a64d85a0f70867b0689a5978d685d8,799e0fea022754fee686d15dff1f012b82a0c9f0a9e8010099844d5b016e06d2c2d6449eabdd5e1beb102e3119c16b7fa6f34aaf5b62717ea47334b07124c105"
	v1Gnot3 = "152000000,1700000102,2ee0507e21ac34639f208eb866a6509fc41960f4aae0cbcbb27419b31bf53368,30c122d29479f835171fb25010ec23b256f6bf63381d7141026f254e435fe39a12995bec94f8b726b1395f5fcdb47929cd78ba120d94dc24f39731924063e10b"
)

func TestBoltCommitRevealAndSettlement(cur realm, t *testing.T) {
	trader := chain.PackageAddress("gno.land/r/test/trader")
	ctx := testing.GetContext()
	ctx.ChainID = "dev"
	ctx.Height = 100
	ctx.Time = time.Unix(1700000090, 0)
	ctx.OriginCaller = trader
	testing.SetContext(ctx)

	if oracle.Admin() == "" {
		oracle.BootstrapAdmin(cross(cur))
	}
	oracle.AddSigner(cross(cur), s1Pub, "s1")
	oracle.AddSigner(cross(cur), s2Pub, "s2")
	oracle.AddSigner(cross(cur), s3Pub, "s3")
	oracle.SetThreshold(cross(cur), 3)
	oracle.RegisterFeed(cross(cur), "GNOT/USD", 8, 120, 1000, 60, 15, 30, 8)

	id1 := CommitPerpOrder(cross(cur), "GNOT/USD", "LONG", 151000000000, 100000, 151000000, 200)
	if id1 == 0 {
		t.Fatalf("expected non-zero order ID")
	}

	ctx.Height = 101
	ctx.Time = time.Unix(1700000110, 0)
	testing.SetContext(ctx)

	packed := v1Gnot1 + ";" + v1Gnot2 + ";" + v1Gnot3
	fillPrice, base := SettlePerpOrderWithBolt(cross(cur), id1, 101, packed)
	if fillPrice != 151000000 || base != 100000000000 {
		t.Fatalf("bad fill %d %d", fillPrice, base)
	}

	ctx.Height = 102
	ctx.Time = time.Unix(1700000112, 0)
	testing.SetContext(ctx)
	id2 := CommitPerpOrder(cross(cur), "GNOT/USD", "SHORT", 10000000000, 50000, 100000000, 100)
	CancelExpiredOrder(cross(cur), id2)

	exported := ExportBoltJSON()
	if !strings.Contains(exported, `"settled_count":1`) || !strings.Contains(exported, `"status":"SETTLED"`) || !strings.Contains(exported, `"status":"CANCELLED"`) {
		t.Fatalf("unexpected ExportBoltJSON:\n%s", exported)
	}

	rendered := Render("")
	if !strings.Contains(rendered, "Astro Bolt") || !strings.Contains(rendered, "SETTLED") {
		t.Fatalf("unexpected Render:\n%s", rendered)
	}
}
