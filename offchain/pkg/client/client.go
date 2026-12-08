package client

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/astrooracle/offchain/pkg/aggregator"
	"github.com/astrooracle/offchain/pkg/protocol"
)

var (
	ErrQuorumNotMet = errors.New("astrooracle/client: bundle quorum not met")
	ErrStaleBundle  = errors.New("astrooracle/client: bundle timestamp exceeds maxAgeSec")
)

// Client fetches and validates Pull-Oracle bundles from an AstroOracle Aggregator Pull-API.
type Client struct {
	baseURL    string
	httpClient *http.Client
	nowFn      func() time.Time
}

// New constructs a Client targeting aggregatorURL.
func New(aggregatorURL string) (*Client, error) {
	trimmed := strings.TrimRight(strings.TrimSpace(aggregatorURL), "/")
	if trimmed == "" {
		return nil, errors.New("astrooracle/client: aggregatorURL is required")
	}
	return &Client{
		baseURL:    trimmed,
		httpClient: &http.Client{Timeout: 8 * time.Second},
		nowFn:      time.Now,
	}, nil
}

// FetchBundle retrieves a single feed's Pull-API bundle and enforces minSigners and maxAgeSec.
func (c *Client) FetchBundle(ctx context.Context, feedID string, maxAgeSec int64, minSigners int) (aggregator.PriceBundle, error) {
	if strings.TrimSpace(feedID) == "" {
		return aggregator.PriceBundle{}, errors.New("astrooracle/client: feedID is required")
	}
	endpoint := c.baseURL + "/v1/prices/" + url.PathEscape(feedID)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return aggregator.PriceBundle{}, err
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return aggregator.PriceBundle{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		return aggregator.PriceBundle{}, fmt.Errorf("aggregator HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var bundle aggregator.PriceBundle
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&bundle); err != nil {
		return aggregator.PriceBundle{}, err
	}
	if err := c.validateBundle(bundle, maxAgeSec, minSigners); err != nil {
		return aggregator.PriceBundle{}, err
	}
	return bundle, nil
}

// FetchAllBundles retrieves all currently cached bundles from `/v1/prices`.
func (c *Client) FetchAllBundles(ctx context.Context) ([]aggregator.PriceBundle, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+"/v1/prices", nil)
	if err != nil {
		return nil, err
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("aggregator HTTP %d", resp.StatusCode)
	}
	var payload struct {
		Feeds []aggregator.PriceBundle `json:"feeds"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 4<<20)).Decode(&payload); err != nil {
		return nil, err
	}
	return payload.Feeds, nil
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
	reqSigners := minSigners
	if reqSigners <= 0 {
		reqSigners = bundle.Threshold
	}
	if reqSigners <= 0 {
		reqSigners = 1
	}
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
