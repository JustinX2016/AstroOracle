package registry

import (
	"chain"
	"strings"
	"testing"
	"time"

	"gno.land/r/astrooracle/oracle"
)

const candidatePub = "1111111111111111111111111111111111111111111111111111111111111111"

func TestSignerApplicationAndReview(cur realm, t *testing.T) {
	ctx := testing.GetContext()
	ctx.ChainID = "dev"
	ctx.Height = 200
	ctx.Time = time.Unix(1700000500, 0)
	adminAddr := chain.PackageAddress("gno.land/r/test/admin")
	ctx.OriginCaller = adminAddr
	testing.SetContext(ctx)

	if oracle.Admin() == "" {
		oracle.BootstrapAdmin(cross(cur))
	}

	ctx.OriginCaller = chain.PackageAddress("gno.land/r/test/operator")
	testing.SetContext(ctx)
	id := ApplyAsSigner(
		cross(cur),
		candidatePub,
		"ap-southeast-node-01",
		"AstroStake Lab",
		"Singapore (ap-southeast-1)",
		"github.com/JustinX2016",
		"4 vCPU / 8 GB RAM / Docker + systemd Ed25519 HSM",
	)
	if id != 1 {
		t.Fatalf("expected app id 1, got %d", id)
	}

	ctx.OriginCaller = adminAddr
	testing.SetContext(ctx)
	ReviewApplication(cross(cur), candidatePub, "APPROVED", "Verified SLA & latency")

	jsonOut := ExportApplicationsJSON()
	if !strings.Contains(jsonOut, `"status":"APPROVED"`) || !strings.Contains(jsonOut, "AstroStake Lab") {
		t.Fatalf("unexpected ExportApplicationsJSON:\n%s", jsonOut)
	}
	rendered := Render("")
	if !strings.Contains(rendered, "ap-southeast-node-01") {
		t.Fatalf("unexpected Render:\n%s", rendered)
	}
}
