package client

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"

	"github.com/astrooracle/offchain/pkg/protocol"
)

// VRFHealth mirrors GET /api/vrf/health.
type VRFHealth struct {
	Status         string `json:"status"`
	Mode           string `json:"mode"`
	Scheme         string `json:"scheme"`
	Domain         string `json:"domain"`
	IsolatedKeys   bool   `json:"isolated_keys"`
	ChainID        string `json:"chain_id"`
	RealmPath      string `json:"realm_path"`
	VRFRealm       string `json:"vrf_realm"`
	Threshold      int    `json:"threshold"`
	AllowedSigners int    `json:"allowed_signers"`
}

// VRFSignerProof holds one Ed25519 signature entry from POST /api/vrf/v1/prove.
type VRFSignerProof struct {
	PubKeyHex    string `json:"pub_key_hex"`
	SignatureHex string `json:"signature_hex"`
}

// VRFProveRequest specifies inputs for POST /api/vrf/v1/prove.
type VRFProveRequest struct {
	RequestID     uint64 `json:"request_id"`
	Seed          string `json:"seed"`
	Requester     string `json:"requester"`
	RequestHeight int64  `json:"request_height"`
	NumWords      uint8  `json:"num_words"`
	VRFRealm      string `json:"vrf_realm,omitempty"`
}

// VRFProveResponse captures the deterministic M-of-N VRF proof bundle.
type VRFProveResponse struct {
	Domain         string           `json:"domain"`
	Scheme         string           `json:"scheme"`
	ChainID        string           `json:"chain_id"`
	VRFRealm       string           `json:"vrf_realm"`
	RequestID      string           `json:"request_id"`
	Seed           string           `json:"seed"`
	Requester      string           `json:"requester"`
	RequestHeight  string           `json:"request_height"`
	NumWords       int              `json:"num_words"`
	InputDigestHex string           `json:"input_digest_hex"`
	OutputHex      string           `json:"output_hex"`
	Words          []string         `json:"words"`
	Threshold      int              `json:"threshold"`
	SignerCount    int              `json:"signer_count"`
	QuorumMet      bool             `json:"quorum_met"`
	Proofs         []VRFSignerProof `json:"proofs"`
	PackedProofs   string           `json:"packed_proofs"`
}

// VRFVerifyResponse mirrors POST /api/vrf/v1/verify.
type VRFVerifyResponse struct {
	Valid           bool     `json:"valid"`
	QuorumMet       bool     `json:"quorum_met"`
	OutputMatched   bool     `json:"output_matched"`
	VerifiedCount   int      `json:"verified_count"`
	AuthorizedCount int      `json:"authorized_count"`
	Threshold       int      `json:"threshold"`
	InputDigestHex  string   `json:"input_digest_hex"`
	OutputHex       string   `json:"output_hex"`
	Words           []string `json:"words"`
	Signers         []string `json:"signers"`
	Reason          string   `json:"reason,omitempty"`
}

// VRFRequestRecord mirrors writeRequestJSON in r/astrooracle/vrf.
type VRFRequestRecord struct {
	ID            uint64   `json:"id"`
	Requester     string   `json:"requester"`
	Seed          string   `json:"seed"`
	Memo          string   `json:"memo,omitempty"`
	NumWords      uint8    `json:"num_words"`
	MinSigners    int      `json:"min_signers,omitempty"`
	RequestHeight int64    `json:"request_height"`
	RequestTime   int64    `json:"request_time"`
	Status        string   `json:"status"`
	OutputHex     string   `json:"output_hex,omitempty"`
	Words         []string `json:"words,omitempty"`
	FulfillHeight int64    `json:"fulfill_height,omitempty"`
	FulfillTime   int64    `json:"fulfill_time,omitempty"`
	SignerCount   int      `json:"signer_count,omitempty"`
}

// VRFRealmState mirrors ExportVRFJSON() in r/astrooracle/vrf.
type VRFRealmState struct {
	ChainID          string             `json:"chain_id"`
	RealmPath        string             `json:"realm_path"`
	Paused           bool               `json:"paused"`
	MinConfirmBlocks int64              `json:"min_confirm_blocks"`
	MaxFulfillBlocks int64              `json:"max_fulfill_blocks"`
	Threshold        int                `json:"threshold"`
	SignerCount      int                `json:"signer_count"`
	TotalRequests    uint64             `json:"total_requests"`
	ActiveCount      int                `json:"active_count"`
	FulfilledCount   uint64             `json:"fulfilled_count"`
	CancelledCount   uint64             `json:"cancelled_count"`
	ActiveRequests   []VRFRequestRecord `json:"active_requests"`
	RecentRequests   []VRFRequestRecord `json:"recent_requests"`
}

// FunctionsHealth mirrors GET /api/functions/health.
type FunctionsHealth struct {
	Status         string   `json:"status"`
	Mode           string   `json:"mode"`
	Domain         string   `json:"domain"`
	IsolatedKeys   bool     `json:"isolated_keys"`
	ChainID        string   `json:"chain_id"`
	RealmPath      string   `json:"realm_path"`
	FunctionsRealm string   `json:"functions_realm"`
	Threshold      int      `json:"threshold"`
	AllowedSigners int      `json:"allowed_signers"`
	AllowedHosts   []string `json:"allowed_hosts"`
}

// FunctionPresetItem mirrors one preset returned by GET /api/functions/v1/presets.
type FunctionPresetItem struct {
	ID          string `json:"id"`
	Label       string `json:"label"`
	Description string `json:"description"`
	URL         string `json:"url"`
	JSONPath    string `json:"json_path"`
	ValueType   string `json:"value_type"`
}

// FunctionsPresetsResponse mirrors GET /api/functions/v1/presets.
type FunctionsPresetsResponse struct {
	Presets      []FunctionPresetItem `json:"presets"`
	AllowedHosts []string             `json:"allowed_hosts"`
}

// FunctionSignerAttestation represents one signer signature inside FunctionsExecuteResponse.
type FunctionSignerAttestation struct {
	Timestamp    int64  `json:"timestamp"`
	PubKeyHex    string `json:"pub_key_hex"`
	SignatureHex string `json:"signature_hex"`
}

// FunctionExecuteRequest configures POST /api/functions/v1/execute.
type FunctionExecuteRequest struct {
	RequestID      uint64 `json:"request_id,omitempty"`
	URL            string `json:"url"`
	JSONPath       string `json:"json_path"`
	ValueType      string `json:"value_type"`
	FunctionsRealm string `json:"functions_realm,omitempty"`
}

// FunctionExecuteResponse mirrors POST /api/functions/v1/execute.
type FunctionExecuteResponse struct {
	Domain             string                      `json:"domain"`
	ChainID            string                      `json:"chain_id"`
	FunctionsRealm     string                      `json:"functions_realm"`
	RequestID          string                      `json:"request_id"`
	URL                string                      `json:"url"`
	JSONPath           string                      `json:"json_path"`
	ValueType          string                      `json:"value_type"`
	HTTPStatus         int                         `json:"http_status"`
	ResultValue        string                      `json:"result_value"`
	Timestamp          int64                       `json:"timestamp"`
	DigestHex          string                      `json:"digest_hex"`
	LatencyMs          int64                       `json:"latency_ms"`
	Threshold          int                         `json:"threshold"`
	SignerCount        int                         `json:"signer_count"`
	QuorumMet          bool                        `json:"quorum_met"`
	Attestations       []FunctionSignerAttestation `json:"attestations"`
	PackedAttestations string                      `json:"packed_attestations"`
}

// FunctionVerifyResponse mirrors POST /api/functions/v1/verify.
type FunctionVerifyResponse struct {
	Valid           bool     `json:"valid"`
	QuorumMet       bool     `json:"quorum_met"`
	SpreadSec       int64    `json:"spread_sec"`
	VerifiedCount   int      `json:"verified_count"`
	AuthorizedCount int      `json:"authorized_count"`
	Threshold       int      `json:"threshold"`
	Signers         []string `json:"signers"`
	Reason          string   `json:"reason,omitempty"`
}

// FunctionRequestRecord mirrors writeRequestJSON in r/astrooracle/functions.
type FunctionRequestRecord struct {
	ID            uint64 `json:"id"`
	Requester     string `json:"requester"`
	URL           string `json:"url"`
	JSONPath      string `json:"json_path"`
	ValueType     string `json:"value_type"`
	Memo          string `json:"memo,omitempty"`
	MinSigners    int    `json:"min_signers,omitempty"`
	RequestHeight int64  `json:"request_height"`
	RequestTime   int64  `json:"request_time"`
	Status        string `json:"status"`
	HTTPStatus    int    `json:"http_status,omitempty"`
	ResultValue   string `json:"result_value,omitempty"`
	FulfillTime   int64  `json:"fulfill_time,omitempty"`
	FulfillHeight int64  `json:"fulfill_height,omitempty"`
	SignerCount   int    `json:"signer_count,omitempty"`
}

// FunctionsRealmState mirrors ExportFunctionsJSON() in r/astrooracle/functions.
type FunctionsRealmState struct {
	ChainID          string                  `json:"chain_id"`
	RealmPath        string                  `json:"realm_path"`
	Paused           bool                    `json:"paused"`
	MaxAgeSec        int64                   `json:"max_age_sec"`
	MaxSpreadSec     int64                   `json:"max_spread_sec"`
	MaxFulfillBlocks int64                   `json:"max_fulfill_blocks"`
	Threshold        int                     `json:"threshold"`
	SignerCount      int                     `json:"signer_count"`
	TotalRequests    uint64                  `json:"total_requests"`
	ActiveCount      int                     `json:"active_count"`
	FulfilledCount   uint64                  `json:"fulfilled_count"`
	CancelledCount   uint64                  `json:"cancelled_count"`
	ActiveRequests   []FunctionRequestRecord `json:"active_requests"`
	RecentRequests   []FunctionRequestRecord `json:"recent_requests"`
}

// SignerApplication mirrors an operator record from registry / registry_v2.
type SignerApplication struct {
	ID            uint64 `json:"id"`
	Applicant     string `json:"applicant"`
	PubKeyHex     string `json:"pub_key_hex"`
	Moniker       string `json:"moniker"`
	Organization  string `json:"organization"`
	Region        string `json:"region"`
	RegionLabel   string `json:"region_label,omitempty"`
	Contact       string `json:"contact"`
	InfraSpec     string `json:"infra_spec"`
	EndpointURL   string `json:"endpoint_url,omitempty"`
	Status        string `json:"status"`
	ReviewNote    string `json:"review_note"`
	AppliedHeight int64  `json:"applied_height"`
	AppliedTime   int64  `json:"applied_time"`
	UpdatedHeight int64  `json:"updated_height,omitempty"`
}

// RegistryRealmState mirrors ExportApplicationsJSON() in registry / registry_v2.
type RegistryRealmState struct {
	TotalApplications   uint64              `json:"total_applications"`
	Admin               string              `json:"admin"`
	OracleThreshold     int                 `json:"oracle_threshold,omitempty"`
	ActiveOracleSigners int                 `json:"active_oracle_signers,omitempty"`
	TargetStage         string              `json:"target_stage,omitempty"`
	RegionCounts        map[string]int      `json:"region_counts,omitempty"`
	Applications        []SignerApplication `json:"applications"`
}

func (c *Client) doPostJSON(ctx context.Context, endpoint string, body any, maxBytes int64, dst any) error {
	if ctx.Err() != nil {
		return ctx.Err()
	}
	payload, err := json.Marshal(body)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		rawBody, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		return &httpStatusError{
			status: resp.StatusCode,
			body:   strings.TrimSpace(string(rawBody)),
		}
	}
	return json.NewDecoder(io.LimitReader(resp.Body, maxBytes)).Decode(dst)
}

func trimBaseURL(raw, errLabel string) (string, error) {
	cleaned := strings.TrimRight(strings.TrimSpace(raw), "/")
	if cleaned == "" {
		return "", fmt.Errorf("astrooracle/client: %s is required", errLabel)
	}
	return cleaned, nil
}

// FetchVRFHealth queries GET /health on the Astro VRF API.
func (c *Client) FetchVRFHealth(ctx context.Context, vrfBaseURL string) (VRFHealth, error) {
	base, err := trimBaseURL(vrfBaseURL, "vrfBaseURL")
	if err != nil {
		return VRFHealth{}, err
	}
	var out VRFHealth
	if err := c.doGetJSON(ctx, base+"/health", 1<<20, &out); err != nil {
		return VRFHealth{}, err
	}
	return out, nil
}

// ProveVRF calls POST /v1/prove on the Astro VRF API.
func (c *Client) ProveVRF(ctx context.Context, vrfBaseURL string, req VRFProveRequest) (VRFProveResponse, error) {
	base, err := trimBaseURL(vrfBaseURL, "vrfBaseURL")
	if err != nil {
		return VRFProveResponse{}, err
	}
	var out VRFProveResponse
	if err := c.doPostJSON(ctx, base+"/v1/prove", req, 1<<20, &out); err != nil {
		return VRFProveResponse{}, err
	}
	return out, nil
}

// VerifyVRF calls POST /v1/verify on the Astro VRF API.
func (c *Client) VerifyVRF(ctx context.Context, vrfBaseURL string, proveResp VRFProveResponse) (VRFVerifyResponse, error) {
	base, err := trimBaseURL(vrfBaseURL, "vrfBaseURL")
	if err != nil {
		return VRFVerifyResponse{}, err
	}
	var out VRFVerifyResponse
	if err := c.doPostJSON(ctx, base+"/v1/verify", proveResp, 1<<20, &out); err != nil {
		return VRFVerifyResponse{}, err
	}
	return out, nil
}

// FetchVRFState queries <vrfRealm>.ExportVRFJSON() via Gno ABCI vm/qeval.
func (c *Client) FetchVRFState(ctx context.Context, rpcURL, vrfRealm string) (VRFRealmState, error) {
	raw, err := protocol.QueryRealmString(ctx, c.httpClient, rpcURL, vrfRealm, "ExportVRFJSON()")
	if err != nil {
		return VRFRealmState{}, err
	}
	var state VRFRealmState
	if err := json.Unmarshal([]byte(raw), &state); err != nil {
		return VRFRealmState{}, fmt.Errorf("astrooracle/client: parse ExportVRFJSON: %w", err)
	}
	return state, nil
}

// GetVRFRequest queries <vrfRealm>.GetRequestJSON(id) via Gno ABCI vm/qeval.
func (c *Client) GetVRFRequest(ctx context.Context, rpcURL, vrfRealm string, requestID uint64) (VRFRequestRecord, bool, error) {
	raw, err := protocol.QueryRealmString(ctx, c.httpClient, rpcURL, vrfRealm, fmt.Sprintf("GetRequestJSON(%d)", requestID))
	if err != nil {
		return VRFRequestRecord{}, false, err
	}
	var payload struct {
		Found   bool             `json:"found"`
		Request VRFRequestRecord `json:"request"`
	}
	if err := json.Unmarshal([]byte(raw), &payload); err != nil {
		return VRFRequestRecord{}, false, fmt.Errorf("astrooracle/client: parse GetRequestJSON: %w", err)
	}
	return payload.Request, payload.Found, nil
}

// FetchFunctionsHealth queries GET /health on the Astro Functions API.
func (c *Client) FetchFunctionsHealth(ctx context.Context, functionsBaseURL string) (FunctionsHealth, error) {
	base, err := trimBaseURL(functionsBaseURL, "functionsBaseURL")
	if err != nil {
		return FunctionsHealth{}, err
	}
	var out FunctionsHealth
	if err := c.doGetJSON(ctx, base+"/health", 1<<20, &out); err != nil {
		return FunctionsHealth{}, err
	}
	return out, nil
}

// FetchFunctionsPresets queries GET /v1/presets on the Astro Functions API.
func (c *Client) FetchFunctionsPresets(ctx context.Context, functionsBaseURL string) (FunctionsPresetsResponse, error) {
	base, err := trimBaseURL(functionsBaseURL, "functionsBaseURL")
	if err != nil {
		return FunctionsPresetsResponse{}, err
	}
	var out FunctionsPresetsResponse
	if err := c.doGetJSON(ctx, base+"/v1/presets", 1<<20, &out); err != nil {
		return FunctionsPresetsResponse{}, err
	}
	return out, nil
}

// ExecuteFunction calls POST /v1/execute on the Astro Functions API.
func (c *Client) ExecuteFunction(ctx context.Context, functionsBaseURL string, req FunctionExecuteRequest) (FunctionExecuteResponse, error) {
	base, err := trimBaseURL(functionsBaseURL, "functionsBaseURL")
	if err != nil {
		return FunctionExecuteResponse{}, err
	}
	var out FunctionExecuteResponse
	if err := c.doPostJSON(ctx, base+"/v1/execute", req, 1<<20, &out); err != nil {
		return FunctionExecuteResponse{}, err
	}
	return out, nil
}

// VerifyFunction calls POST /v1/verify on the Astro Functions API.
func (c *Client) VerifyFunction(ctx context.Context, functionsBaseURL string, execResp FunctionExecuteResponse) (FunctionVerifyResponse, error) {
	base, err := trimBaseURL(functionsBaseURL, "functionsBaseURL")
	if err != nil {
		return FunctionVerifyResponse{}, err
	}
	var out FunctionVerifyResponse
	if err := c.doPostJSON(ctx, base+"/v1/verify", execResp, 1<<20, &out); err != nil {
		return FunctionVerifyResponse{}, err
	}
	return out, nil
}

// FetchFunctionsState queries <functionsRealm>.ExportFunctionsJSON() via Gno ABCI vm/qeval.
func (c *Client) FetchFunctionsState(ctx context.Context, rpcURL, functionsRealm string) (FunctionsRealmState, error) {
	raw, err := protocol.QueryRealmString(ctx, c.httpClient, rpcURL, functionsRealm, "ExportFunctionsJSON()")
	if err != nil {
		return FunctionsRealmState{}, err
	}
	var state FunctionsRealmState
	if err := json.Unmarshal([]byte(raw), &state); err != nil {
		return FunctionsRealmState{}, fmt.Errorf("astrooracle/client: parse ExportFunctionsJSON: %w", err)
	}
	return state, nil
}

// GetFunctionResult queries <functionsRealm>.GetResultJSON(id) via Gno ABCI vm/qeval.
func (c *Client) GetFunctionResult(ctx context.Context, rpcURL, functionsRealm string, requestID uint64) (FunctionRequestRecord, bool, error) {
	raw, err := protocol.QueryRealmString(ctx, c.httpClient, rpcURL, functionsRealm, fmt.Sprintf("GetResultJSON(%d)", requestID))
	if err != nil {
		return FunctionRequestRecord{}, false, err
	}
	var payload struct {
		Found   bool                  `json:"found"`
		Request FunctionRequestRecord `json:"request"`
	}
	if err := json.Unmarshal([]byte(raw), &payload); err != nil {
		return FunctionRequestRecord{}, false, fmt.Errorf("astrooracle/client: parse GetResultJSON: %w", err)
	}
	return payload.Request, payload.Found, nil
}

// FetchRegistryState queries <registryRealm>.ExportApplicationsJSON() via Gno ABCI vm/qeval.
func (c *Client) FetchRegistryState(ctx context.Context, rpcURL, registryRealm string) (RegistryRealmState, error) {
	raw, err := protocol.QueryRealmString(ctx, c.httpClient, rpcURL, registryRealm, "ExportApplicationsJSON()")
	if err != nil {
		return RegistryRealmState{}, err
	}
	var state RegistryRealmState
	if err := json.Unmarshal([]byte(raw), &state); err != nil {
		return RegistryRealmState{}, fmt.Errorf("astrooracle/client: parse ExportApplicationsJSON: %w", err)
	}
	return state, nil
}
