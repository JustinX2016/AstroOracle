package client

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/astrooracle/offchain/pkg/aggregator"
	"github.com/astrooracle/offchain/pkg/protocol"
)

var (
	ErrQuorumNotMet       = errors.New("astrooracle/client: bundle quorum not met")
	ErrStaleBundle        = errors.New("astrooracle/client: bundle timestamp exceeds maxAgeSec")
	ErrInvalidSignature   = errors.New("astrooracle/client: invalid ed25519 signature in bundle")
	ErrDuplicateSigner    = errors.New("astrooracle/client: duplicate signer observation in bundle")
	ErrUnauthorizedSigner = errors.New("astrooracle/client: unauthorized signer pubkey")
)

const (
	defaultMaxRetries     = 2
	defaultRetryBaseDelay = 150 * time.Millisecond
)

// BundleOptions configures freshness, quorum, and cryptographic verification for FetchBundleWithOptions.
type BundleOptions struct {
	Fresh            bool
	MaxAgeSec        int64
	MinSigners       int
	VerifySignatures bool
	ChainID          string
	RealmPath        string
	AllowedSigners   []string
	MaxFutureSkewSec int64
	MaxSpreadSec     int64
}

// BoltTickFrame mirrors the high-frequency signed frame returned by Astro Bolt HTTP/SSE/WS endpoints.
type BoltTickFrame struct {
	FeedID             string                       `json:"feed_id"`
	Decimals           uint8                        `json:"decimals"`
	MarkPrice          uint64                       `json:"mark_price"`
	BidPrice           uint64                       `json:"bid_price"`
	AskPrice           uint64                       `json:"ask_price"`
	Timestamp          int64                        `json:"timestamp"`
	EmittedAtMs        int64                        `json:"emitted_at_ms"`
	FetchLatencyMs     int64                        `json:"fetch_latency_ms,omitempty"`
	StreamSeq          uint64                       `json:"stream_seq"`
	SourcesCount       int                          `json:"sources_count,omitempty"`
	Threshold          int                          `json:"threshold"`
	SignerCount        int                          `json:"signer_count"`
	QuorumMet          bool                         `json:"quorum_met"`
	Observations       []protocol.SignedObservation `json:"observations"`
	PackedObservations string                       `json:"packed_observations"`
}

// Client fetches and validates Pull-Oracle and Bolt bundles from AstroOracle HTTP endpoints.
type Client struct {
	baseURL        string
	httpClient     *http.Client
	nowFn          func() time.Time
	maxRetries     int
	retryBaseDelay time.Duration
}

// New constructs a Client targeting aggregatorURL.
func New(aggregatorURL string) (*Client, error) {
	trimmed := strings.TrimRight(strings.TrimSpace(aggregatorURL), "/")
	if trimmed == "" {
		return nil, errors.New("astrooracle/client: aggregatorURL is required")
	}
	return &Client{
		baseURL:        trimmed,
		httpClient:     &http.Client{Timeout: 8 * time.Second},
		nowFn:          time.Now,
		maxRetries:     defaultMaxRetries,
		retryBaseDelay: defaultRetryBaseDelay,
	}, nil
}

// SetRetryPolicy overrides bounded transient retry behavior for HTTP GET calls.
func (c *Client) SetRetryPolicy(maxRetries int, baseDelay time.Duration) {
	if maxRetries < 0 {
		maxRetries = 0
	}
	if baseDelay < 0 {
		baseDelay = 0
	}
	c.maxRetries = maxRetries
	c.retryBaseDelay = baseDelay
}

type httpStatusError struct {
	status int
	body   string
}

func (e *httpStatusError) StatusCode() int {
	return e.status
}

func (e *httpStatusError) Error() string {
	if e.body != "" {
		return fmt.Sprintf("aggregator HTTP %d: %s", e.status, e.body)
	}
	return fmt.Sprintf("aggregator HTTP %d", e.status)
}

func (c *Client) doGetJSON(ctx context.Context, endpoint string, maxBytes int64, dst any) error {
	attempts := c.maxRetries + 1
	var lastErr error

	for attempt := 0; attempt < attempts; attempt++ {
		if ctx.Err() != nil {
			return ctx.Err()
		}

		req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
		if err != nil {
			return err
		}

		resp, err := c.httpClient.Do(req)
		if err == nil {
			if resp.StatusCode == http.StatusOK {
				decodeErr := json.NewDecoder(io.LimitReader(resp.Body, maxBytes)).Decode(dst)
				_ = resp.Body.Close()
				return decodeErr
			}
			rawBody, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
			_ = resp.Body.Close()
			statusErr := &httpStatusError{
				status: resp.StatusCode,
				body:   strings.TrimSpace(string(rawBody)),
			}
			lastErr = statusErr
			transient := resp.StatusCode == http.StatusTooManyRequests || resp.StatusCode >= 500
			if !transient {
				return statusErr
			}
		} else {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			lastErr = err
		}

		if attempt+1 >= attempts {
			break
		}
		if c.retryBaseDelay > 0 {
			wait := c.retryBaseDelay * time.Duration(1<<attempt)
			timer := time.NewTimer(wait)
			select {
			case <-ctx.Done():
				timer.Stop()
				return ctx.Err()
			case <-timer.C:
			}
		}
	}
	return lastErr
}

// FetchBundle retrieves a single feed's Pull-API bundle and enforces minSigners and maxAgeSec.
func (c *Client) FetchBundle(ctx context.Context, feedID string, maxAgeSec int64, minSigners int) (aggregator.PriceBundle, error) {
	return c.FetchBundleWithOptions(ctx, feedID, BundleOptions{
		MaxAgeSec:  maxAgeSec,
		MinSigners: minSigners,
	})
}

// FetchBundleWithOptions retrieves a Pull-API bundle with optional cache bypass (`?fresh=1`) and client-side Ed25519 verification.
func (c *Client) FetchBundleWithOptions(ctx context.Context, feedID string, opts BundleOptions) (aggregator.PriceBundle, error) {
	cleanFeed := strings.TrimSpace(feedID)
	if cleanFeed == "" {
		return aggregator.PriceBundle{}, errors.New("astrooracle/client: feedID is required")
	}
	endpoint := c.baseURL + "/v1/prices/" + url.PathEscape(cleanFeed)
	if opts.Fresh {
		endpoint += "?fresh=1"
	}
	var bundle aggregator.PriceBundle
	if err := c.doGetJSON(ctx, endpoint, 1<<20, &bundle); err != nil {
		return aggregator.PriceBundle{}, err
	}
	if err := c.validateBundle(bundle, opts.MaxAgeSec, opts.MinSigners); err != nil {
		return aggregator.PriceBundle{}, err
	}
	if opts.VerifySignatures {
		if err := c.verifyBundleSignatures(bundle, opts); err != nil {
			return aggregator.PriceBundle{}, err
		}
	}
	return bundle, nil
}

// FetchAllBundles retrieves all currently cached bundles from `/v1/prices`.
func (c *Client) FetchAllBundles(ctx context.Context) ([]aggregator.PriceBundle, error) {
	return c.FetchAllBundlesWithOptions(ctx, false)
}

// FetchAllBundlesWithOptions retrieves all bundles from `/v1/prices`, optionally bypassing edge cache with `?fresh=1`.
func (c *Client) FetchAllBundlesWithOptions(ctx context.Context, fresh bool) ([]aggregator.PriceBundle, error) {
	endpoint := c.baseURL + "/v1/prices"
	if fresh {
		endpoint += "?fresh=1"
	}
	var payload struct {
		Feeds []aggregator.PriceBundle `json:"feeds"`
	}
	if err := c.doGetJSON(ctx, endpoint, 4<<20, &payload); err != nil {
		return nil, err
	}
	return payload.Feeds, nil
}

// FetchBoltTick fetches the latest high-frequency signed BoltTickFrame for a single feed.
func (c *Client) FetchBoltTick(ctx context.Context, boltBaseURL, feedID string, fresh bool) (BoltTickFrame, error) {
	cleanBase := strings.TrimRight(strings.TrimSpace(boltBaseURL), "/")
	if cleanBase == "" {
		return BoltTickFrame{}, errors.New("astrooracle/client: boltBaseURL is required")
	}
	cleanFeed := strings.TrimSpace(feedID)
	if cleanFeed == "" {
		return BoltTickFrame{}, errors.New("astrooracle/client: feedID is required")
	}
	endpoint := cleanBase + "/v1/ticks/" + url.PathEscape(cleanFeed)
	if fresh {
		endpoint += "?fresh=1"
	}
	var tick BoltTickFrame
	if err := c.doGetJSON(ctx, endpoint, 1<<20, &tick); err != nil {
		return BoltTickFrame{}, err
	}
	return tick, nil
}

// FetchBoltTickAfter fetches the earliest BoltTickFrame strictly after `afterTs` (with optional upper bound `maxTs > afterTs`).
func (c *Client) FetchBoltTickAfter(ctx context.Context, boltBaseURL, feedID string, afterTs, maxTs int64) (BoltTickFrame, error) {
	cleanBase := strings.TrimRight(strings.TrimSpace(boltBaseURL), "/")
	if cleanBase == "" {
		return BoltTickFrame{}, errors.New("astrooracle/client: boltBaseURL is required")
	}
	cleanFeed := strings.TrimSpace(feedID)
	if cleanFeed == "" {
		return BoltTickFrame{}, errors.New("astrooracle/client: feedID is required")
	}
	if afterTs <= 0 {
		return BoltTickFrame{}, errors.New("astrooracle/client: afterTs must be positive")
	}
	if maxTs > 0 && maxTs <= afterTs {
		return BoltTickFrame{}, errors.New("astrooracle/client: maxTs must be greater than afterTs")
	}
	q := url.Values{}
	q.Set("feed", cleanFeed)
	q.Set("after_ts", strconv.FormatInt(afterTs, 10))
	if maxTs > 0 {
		q.Set("max_ts", strconv.FormatInt(maxTs, 10))
	}
	endpoint := cleanBase + "/v1/ticks/at?" + q.Encode()
	var tick BoltTickFrame
	if err := c.doGetJSON(ctx, endpoint, 1<<20, &tick); err != nil {
		return BoltTickFrame{}, err
	}
	return tick, nil
}

// TrimToQuorum deduplicates observations by normalized pubkey (keeping freshest), keeps the `m` freshest observations, sorts them deterministically by pubkey, and re-packs `PackedObservations` for gas minimization.
func TrimToQuorum(bundle aggregator.PriceBundle, m int) (aggregator.PriceBundle, error) {
	if m <= 0 {
		return aggregator.PriceBundle{}, errors.New("astrooracle/client: quorum m must be positive")
	}
	obs := bundle.Observations
	if len(obs) == 0 && strings.TrimSpace(bundle.PackedObservations) != "" {
		parsed, err := protocol.ParsePackedObservations(bundle.PackedObservations)
		if err != nil {
			return aggregator.PriceBundle{}, err
		}
		obs = parsed
	}
	if len(obs) == 0 {
		return aggregator.PriceBundle{}, fmt.Errorf("%w: no observations present", ErrQuorumNotMet)
	}

	byPub := make(map[string]protocol.SignedObservation, len(obs))
	for _, o := range obs {
		pub := protocol.NormalizeHex(o.PubKeyHex)
		sig := protocol.NormalizeHex(o.SignatureHex)
		if pub == "" {
			continue
		}
		norm := protocol.SignedObservation{
			Price:        o.Price,
			Timestamp:    o.Timestamp,
			PubKeyHex:    pub,
			SignatureHex: sig,
		}
		prev, exists := byPub[pub]
		if !exists || norm.Timestamp > prev.Timestamp || (norm.Timestamp == prev.Timestamp && norm.Price > prev.Price) {
			byPub[pub] = norm
		}
	}

	if len(byPub) < m {
		return aggregator.PriceBundle{}, fmt.Errorf("%w: have %d unique signers, need %d", ErrQuorumNotMet, len(byPub), m)
	}

	unique := make([]protocol.SignedObservation, 0, len(byPub))
	for _, o := range byPub {
		unique = append(unique, o)
	}
	sort.Slice(unique, func(i, j int) bool {
		if unique[i].Timestamp != unique[j].Timestamp {
			return unique[i].Timestamp > unique[j].Timestamp
		}
		return unique[i].PubKeyHex < unique[j].PubKeyHex
	})

	selected := append([]protocol.SignedObservation(nil), unique[:m]...)
	sort.Slice(selected, func(i, j int) bool {
		return selected[i].PubKeyHex < selected[j].PubKeyHex
	})

	packed, err := protocol.PackObservations(selected)
	if err != nil {
		return aggregator.PriceBundle{}, err
	}

	prices := make([]uint64, len(selected))
	timestamps := make([]int64, len(selected))
	for i, o := range selected {
		prices[i] = o.Price
		timestamps[i] = o.Timestamp
	}

	out := bundle
	out.Observations = selected
	out.PackedObservations = packed
	out.SignerCount = len(selected)
	out.MedianPrice = medianUint64(prices)
	out.MedianTimestamp = medianInt64(timestamps)
	if bundle.Threshold > 0 {
		out.QuorumMet = len(selected) >= bundle.Threshold
	} else {
		out.QuorumMet = true
	}
	return out, nil
}

// BuildBatchPayload encodes multiple verified bundles into `UpdatePricesBatchPacked` wire format.
func BuildBatchPayload(bundles []aggregator.PriceBundle) (string, error) {
	if len(bundles) == 0 {
		return "", errors.New("astrooracle/client: empty bundles slice")
	}
	updates := make([]protocol.BatchFeedUpdate, 0, len(bundles))
	for _, b := range bundles {
		updates = append(updates, protocol.BatchFeedUpdate{
			FeedID:       b.FeedID,
			Observations: b.Observations,
		})
	}
	return protocol.PackBatch(updates)
}

func (c *Client) validateBundle(bundle aggregator.PriceBundle, maxAgeSec int64, minSigners int) error {
	reqSigners := requiredSigners(bundle, minSigners)
	if !bundle.QuorumMet || bundle.SignerCount < reqSigners || bundle.PackedObservations == "" {
		return fmt.Errorf("%w: got %d/%d", ErrQuorumNotMet, bundle.SignerCount, reqSigners)
	}
	if maxAgeSec > 0 {
		now := c.nowFn().Unix()
		if now-bundle.MedianTimestamp > maxAgeSec {
			return fmt.Errorf("%w: age=%ds > max=%ds", ErrStaleBundle, now-bundle.MedianTimestamp, maxAgeSec)
		}
	}
	return nil
}

func (c *Client) verifyBundleSignatures(bundle aggregator.PriceBundle, opts BundleOptions) error {
	if strings.TrimSpace(opts.ChainID) == "" || strings.TrimSpace(opts.RealmPath) == "" {
		return errors.New("astrooracle/client: ChainID and RealmPath are required when VerifySignatures is true")
	}
	obs := bundle.Observations
	if len(obs) == 0 {
		parsed, err := protocol.ParsePackedObservations(bundle.PackedObservations)
		if err != nil {
			return err
		}
		obs = parsed
	}
	var allowed map[string]struct{}
	if len(opts.AllowedSigners) > 0 {
		allowed = make(map[string]struct{}, len(opts.AllowedSigners))
		for _, k := range opts.AllowedSigners {
			norm := protocol.NormalizeHex(k)
			if norm != "" {
				allowed[norm] = struct{}{}
			}
		}
	}

	seen := make(map[string]struct{}, len(obs))
	now := c.nowFn().Unix()
	var minTs, maxTs int64
	validCount := 0

	for i, o := range obs {
		pub := protocol.NormalizeHex(o.PubKeyHex)
		if _, dup := seen[pub]; dup {
			return fmt.Errorf("%w: %s", ErrDuplicateSigner, pub)
		}
		seen[pub] = struct{}{}

		if allowed != nil {
			if _, ok := allowed[pub]; !ok {
				return fmt.Errorf("%w: %s", ErrUnauthorizedSigner, pub)
			}
		}
		if !protocol.VerifyObservation(opts.ChainID, opts.RealmPath, bundle.FeedID, bundle.Decimals, o) {
			return fmt.Errorf("%w: signer %s", ErrInvalidSignature, pub)
		}
		if opts.MaxFutureSkewSec > 0 && o.Timestamp > now+opts.MaxFutureSkewSec {
			return fmt.Errorf("%w: future observation timestamp %d > now+%d", ErrStaleBundle, o.Timestamp, opts.MaxFutureSkewSec)
		}
		if opts.MaxAgeSec > 0 && now-o.Timestamp > opts.MaxAgeSec {
			return fmt.Errorf("%w: signer %s timestamp exceeded maxAgeSec", ErrStaleBundle, pub)
		}
		if i == 0 || o.Timestamp < minTs {
			minTs = o.Timestamp
		}
		if i == 0 || o.Timestamp > maxTs {
			maxTs = o.Timestamp
		}
		validCount++
	}

	if opts.MaxSpreadSec > 0 && validCount > 1 && maxTs-minTs > opts.MaxSpreadSec {
		return fmt.Errorf("%w: timestamp spread %ds exceeds %ds", ErrStaleBundle, maxTs-minTs, opts.MaxSpreadSec)
	}
	reqSigners := requiredSigners(bundle, opts.MinSigners)
	if validCount < reqSigners {
		return fmt.Errorf("%w: verified %d/%d", ErrQuorumNotMet, validCount, reqSigners)
	}
	return nil
}

func requiredSigners(bundle aggregator.PriceBundle, minSigners int) int {
	req := minSigners
	if req <= 0 {
		req = bundle.Threshold
	}
	if req <= 0 {
		req = 1
	}
	return req
}

func medianUint64(vals []uint64) uint64 {
	sorted := append([]uint64(nil), vals...)
	sort.Slice(sorted, func(i, j int) bool { return sorted[i] < sorted[j] })
	n := len(sorted)
	if n%2 == 1 {
		return sorted[n/2]
	}
	a, b := sorted[n/2-1], sorted[n/2]
	return a + (b-a)/2
}

func medianInt64(vals []int64) int64 {
	sorted := append([]int64(nil), vals...)
	sort.Slice(sorted, func(i, j int) bool { return sorted[i] < sorted[j] })
	n := len(sorted)
	if n%2 == 1 {
		return sorted[n/2]
	}
	a, b := sorted[n/2-1], sorted[n/2]
	return a + (b-a)/2
}
