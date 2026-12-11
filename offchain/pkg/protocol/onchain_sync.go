package protocol

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"sort"
	"strconv"
	"strings"
)

// CommitteeSigner mirrors an authorized Ed25519 signer entry returned by oracle_v2.ExportStateJSON().
type CommitteeSigner struct {
	PubKeyHex string `json:"pub_key_hex"`
	Label     string `json:"label"`
	Active    bool   `json:"active"`
}

// CommitteeState captures the active threshold and signer allowlist synced from GnoVM on-chain state.
type CommitteeState struct {
	ChainID     string            `json:"chain_id"`
	Threshold   int               `json:"threshold"`
	SignerCount int               `json:"signer_count"`
	Signers     []CommitteeSigner `json:"signers"`
}

type abciRPCResponse struct {
	Error *struct {
		Code    int    `json:"code"`
		Message string `json:"message"`
		Data    string `json:"data"`
	} `json:"error"`
	Result *struct {
		Response *struct {
			ResponseBase *abciResponseLeaf `json:"ResponseBase"`
			Error        json.RawMessage   `json:"Error"`
			Data         string            `json:"Data"`
			Log          string            `json:"Log"`
		} `json:"response"`
	} `json:"result"`
}

type abciResponseLeaf struct {
	Error json.RawMessage `json:"Error"`
	Data  string          `json:"Data"`
	Log   string          `json:"Log"`
}

func unwrapGnoQEvalString(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if strings.HasPrefix(trimmed, "(") && strings.HasSuffix(trimmed, " string)") {
		inner := strings.TrimSpace(strings.TrimSuffix(strings.TrimPrefix(trimmed, "("), " string)"))
		if unq, err := strconv.Unquote(inner); err == nil {
			return unq
		}
	}
	if strings.HasPrefix(trimmed, `"`) && strings.HasSuffix(trimmed, `"`) {
		if unq, err := strconv.Unquote(trimmed); err == nil {
			return unq
		}
	}
	return trimmed
}

func isLowerHex64(s string) bool {
	if len(s) != 64 {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f')) {
			return false
		}
	}
	return true
}

func hasABCIError(raw json.RawMessage) bool {
	s := strings.TrimSpace(string(raw))
	return s != "" && s != "null" && s != `""` && s != "{}"
}

// QueryRealmString evaluates <realmPath>.<expr> via ABCI vm/qeval and returns the unwrapped string result.
func QueryRealmString(
	ctx context.Context,
	httpClient *http.Client,
	rpcURL, realmPath, expr string,
) (string, error) {
	if strings.TrimSpace(rpcURL) == "" || strings.TrimSpace(realmPath) == "" || strings.TrimSpace(expr) == "" {
		return "", errors.New("protocol: rpcURL, realmPath, and expr are required")
	}
	if httpClient == nil {
		httpClient = http.DefaultClient
	}

	fullExpr := fmt.Sprintf("%s.%s", strings.TrimSpace(realmPath), strings.TrimSpace(expr))
	reqBody, err := json.Marshal(map[string]any{
		"jsonrpc": "2.0",
		"id":      1,
		"method":  "abci_query",
		"params": map[string]string{
			"path": "vm/qeval",
			"data": base64.StdEncoding.EncodeToString([]byte(fullExpr)),
		},
	})
	if err != nil {
		return "", err
	}

	target := strings.TrimRight(strings.TrimSpace(rpcURL), "/") + "/"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, target, bytes.NewReader(reqBody))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("protocol: rpc %s returned HTTP %d", rpcURL, resp.StatusCode)
	}

	rawBytes, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return "", err
	}

	var parsed abciRPCResponse
	if err := json.Unmarshal(rawBytes, &parsed); err != nil {
		return "", fmt.Errorf("protocol: decode rpc json: %w", err)
	}
	if parsed.Error != nil {
		return "", fmt.Errorf("protocol: rpc error %s (%s)", parsed.Error.Message, parsed.Error.Data)
	}
	if parsed.Result == nil || parsed.Result.Response == nil {
		return "", errors.New("protocol: missing abci_query response")
	}

	var b64Data, errLog string
	var abciErr json.RawMessage
	if parsed.Result.Response.ResponseBase != nil {
		b64Data = parsed.Result.Response.ResponseBase.Data
		abciErr = parsed.Result.Response.ResponseBase.Error
		errLog = parsed.Result.Response.ResponseBase.Log
	} else {
		b64Data = parsed.Result.Response.Data
		abciErr = parsed.Result.Response.Error
		errLog = parsed.Result.Response.Log
	}

	if hasABCIError(abciErr) || strings.TrimSpace(b64Data) == "" {
		return "", fmt.Errorf("protocol: abci_query failed (%s)", errLog)
	}

	decoded, err := base64.StdEncoding.DecodeString(strings.TrimSpace(b64Data))
	if err != nil {
		return "", fmt.Errorf("protocol: decode base64 abci data: %w", err)
	}
	return unwrapGnoQEvalString(string(decoded)), nil
}

// QueryLatestBlockHeight fetches the latest block height from Tendermint /status.
func QueryLatestBlockHeight(ctx context.Context, httpClient *http.Client, rpcURL string) (int64, error) {
	cleanRPC := strings.TrimRight(strings.TrimSpace(rpcURL), "/")
	if cleanRPC == "" {
		return 0, errors.New("protocol: rpcURL is required")
	}
	if httpClient == nil {
		httpClient = http.DefaultClient
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, cleanRPC+"/status", nil)
	if err != nil {
		return 0, err
	}
	resp, err := httpClient.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return 0, fmt.Errorf("protocol: rpc /status returned HTTP %d", resp.StatusCode)
	}
	var payload struct {
		Result *struct {
			SyncInfo struct {
				LatestBlockHeight string `json:"latest_block_height"`
			} `json:"sync_info"`
		} `json:"result"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&payload); err != nil {
		return 0, fmt.Errorf("protocol: decode /status json: %w", err)
	}
	if payload.Result == nil {
		return 0, errors.New("protocol: missing /status result")
	}
	h, err := strconv.ParseInt(strings.TrimSpace(payload.Result.SyncInfo.LatestBlockHeight), 10, 64)
	if err != nil {
		return 0, fmt.Errorf("protocol: invalid latest_block_height %q: %w", payload.Result.SyncInfo.LatestBlockHeight, err)
	}
	return h, nil
}

// FetchOnChainCommittee queries <realmPath>.ExportStateJSON() via ABCI vm/qeval and returns validated active signers.
func FetchOnChainCommittee(
	ctx context.Context,
	httpClient *http.Client,
	rpcURL, realmPath string,
) (CommitteeState, error) {
	innerJSON, err := QueryRealmString(ctx, httpClient, rpcURL, realmPath, "ExportStateJSON()")
	if err != nil {
		return CommitteeState{}, err
	}

	var state CommitteeState
	if err := json.Unmarshal([]byte(innerJSON), &state); err != nil {
		return CommitteeState{}, fmt.Errorf("protocol: parse ExportStateJSON: %w", err)
	}

	byPub := make(map[string]CommitteeSigner, len(state.Signers))
	for _, s := range state.Signers {
		if !s.Active {
			continue
		}
		norm := NormalizeHex(s.PubKeyHex)
		if !isLowerHex64(norm) {
			continue
		}
		if _, dup := byPub[norm]; !dup {
			byPub[norm] = CommitteeSigner{
				PubKeyHex: norm,
				Label:     strings.TrimSpace(s.Label),
				Active:    true,
			}
		}
	}

	if len(byPub) == 0 {
		return CommitteeState{}, errors.New("protocol: on-chain committee has zero active valid signers")
	}
	if state.Threshold < 1 || state.Threshold > len(byPub) {
		return CommitteeState{}, fmt.Errorf("protocol: invalid on-chain threshold %d for %d active signers", state.Threshold, len(byPub))
	}

	keys := make([]string, 0, len(byPub))
	for k := range byPub {
		keys = append(keys, k)
	}
	sort.Strings(keys)

	cleanSigners := make([]CommitteeSigner, 0, len(keys))
	for _, k := range keys {
		cleanSigners = append(cleanSigners, byPub[k])
	}

	state.Signers = cleanSigners
	state.SignerCount = len(cleanSigners)
	return state, nil
}

// FetchOnChainCommitteeMultiRPC fails over across rpcURLs and returns the first valid on-chain committee snapshot.
func FetchOnChainCommitteeMultiRPC(
	ctx context.Context,
	httpClient *http.Client,
	rpcURLs []string,
	realmPath string,
) (CommitteeState, error) {
	seen := make(map[string]bool, len(rpcURLs))
	var errs []error
	for _, raw := range rpcURLs {
		u := strings.TrimRight(strings.TrimSpace(raw), "/")
		low := strings.ToLower(u)
		if !(strings.HasPrefix(low, "http://") || strings.HasPrefix(low, "https://")) {
			continue
		}
		if seen[u] {
			continue
		}
		seen[u] = true

		state, err := FetchOnChainCommittee(ctx, httpClient, u, realmPath)
		if err == nil {
			return state, nil
		}
		errs = append(errs, fmt.Errorf("%s: %w", u, err))
	}
	if len(errs) == 0 {
		return CommitteeState{}, errors.New("protocol: no valid http(s) rpc urls configured")
	}
	return CommitteeState{}, errors.Join(errs...)
}
