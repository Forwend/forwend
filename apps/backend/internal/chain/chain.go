// Package chain owns backend EVM endpoint configuration, clients and failover.
package chain

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum/rpc"
	"github.com/forwend/forwend/apps/backend/internal/outbound"
	"github.com/gorilla/websocket"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type RPCs struct {
	Client *rpc.Client
	pool   *pool
}

func (r RPCs) Close() {
	r.Client.Close()
	r.pool.http.CloseIdleConnections()
	for _, e := range r.pool.endpoints {
		if e.sock != nil {
			e.sock.close()
		}
	}
}

// budget, when not nil, spaces this pool's calls with the other processes' (Budget).
func NewRPCs(spec Spec, rate float64, budget *Budget) (RPCs, error) {
	if err := validate(spec); err != nil {
		return RPCs{}, err
	}
	if !(rate > 0) || math.IsInf(rate, 0) {
		return RPCs{}, fmt.Errorf("invalid RPC rate")
	}
	p := &pool{chainID: spec.ChainID, perCall: time.Duration(float64(time.Second) / rate), timeout: attemptTimeout,
		http: outbound.Client(spec.AllowLoopback), maxHeadAge: spec.MaxHeadAge, confirmTag: HeadTag(spec.ConfirmTag), budget: budget}
	// A wss endpoint dials through the same destination checks, never a proxy, and never follows a redirect.
	dialer := &websocket.Dialer{NetDialContext: outbound.Dialer(spec.AllowLoopback).DialContext, HandshakeTimeout: attemptTimeout}
	for _, e := range ordered(spec.Endpoints) {
		ep := &endpoint{url: e.URL, host: hostOf(e.URL), name: e.ID, tier: e.Tier, budgetGroup: e.BudgetGroup}
		if strings.HasPrefix(e.URL, "wss://") || strings.HasPrefix(e.URL, "ws://") {
			ep.sock = newSocket(e.URL, dialer)
		}
		p.endpoints = append(p.endpoints, ep)
	}
	r := RPCs{pool: p}
	var err error
	if r.Client, err = rpc.DialOptions(context.Background(), fmt.Sprintf("http://chain-%d", spec.ChainID),
		rpc.WithHTTPClient(&http.Client{Transport: transport{p}})); err != nil {
		return RPCs{}, err
	}
	return r, nil
}

var urlKey = regexp.MustCompile(`(?:https?|wss?)://[^\s"'<>]+`)

func Redact(err error) string { return urlKey.ReplaceAllString(err.Error(), "<rpc-url>") }

func hostOf(raw string) string {
	u, err := url.Parse(raw)
	if err != nil {
		return ""
	}
	return u.Host
}

// ErrHalted: the chain rolled back below the head the watcher recorded; booking and settling wait
// until the halt is cleared.
var ErrHalted = errors.New("chain halted: it rolled back below its confirmed head")

// Enabled leaves out halted chains, so the worker and the signer stop their jobs as for a disabled chain.
func Enabled(ctx context.Context, pool *pgxpool.Pool) ([]uint64, error) {
	rows, err := pool.Query(ctx, `SELECT chain_id FROM chains WHERE enabled
		AND chain_id NOT IN (SELECT chain_id FROM chain_cursors WHERE halted_at IS NOT NULL) ORDER BY chain_id`)
	if err != nil {
		return nil, fmt.Errorf("list enabled chains: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uint64])
	if err != nil {
		return nil, fmt.Errorf("list enabled chains: %w", err)
	}
	return ids, nil
}
