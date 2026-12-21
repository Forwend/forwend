package x402

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
)

const (
	Verified = "verified"
	Settling = "settling"
	Settled  = "settled"
	Failed   = "failed"
)

// Payment is an agent's payment: verified and its nonce reserved, then settling, then settled or failed.
type Payment struct {
	ID, Status      string
	ChainID         uint64
	Token, Symbol   string
	Decimals        int
	Amount          *big.Int
	Payer, PayTo    string
	Resource        Resource
	TxHash, Failure string
	Store           string
	Live            bool
	CreatedAt       time.Time
	SettledAt       *time.Time
}

// Response is the PAYMENT-RESPONSE the agent gets for a settling, settled or failed payment.
func (p Payment) Response() SettleResponse {
	reason := p.Failure
	if p.Status == Settling {
		reason = "settlement_pending"
	}
	return SettleResponse{Success: p.Status == Settled, ErrorReason: reason, Payer: p.Payer, Transaction: p.TxHash,
		Network: Network(p.ChainID)}
}

// PayRequest is what the merchant's server sends: the agent's PAYMENT-SIGNATURE header, the route's price and what
// it serves.
type PayRequest struct {
	Signature string
	Price     string
	Resource  Resource
}

// settleTime is the least time an authorization must stay valid: the handler runs, then the facilitator settles.
// maxValidity is the most: the official client signs for MaxTimeoutSeconds, plus a minute of clock skew.
const (
	settleTime  = 6 * time.Second
	maxValidity = (MaxTimeoutSeconds + 60) * time.Second
)

var (
	address   = regexp.MustCompile(`^0x[0-9a-fA-F]{40}$`)
	nonceText = regexp.MustCompile(`^0x[0-9a-fA-F]{64}$`)
	signature = regexp.MustCompile(`^0x(?:[0-9a-fA-F]{2})+$`)
	decimal   = regexp.MustCompile(`^[0-9]{1,20}$`)
)

const paymentColumns = `p.id::text, p.status, p.chain_id, p.token_contract, t.symbol, t.decimals, p.amount::text, p.payer,
	p.pay_to, p.resource, p.description, coalesce(p.tx_hash, ''), coalesce(p.failure, ''), coalesce(p.store_id::text, ''),
	p.livemode, p.created_at, p.settled_at`

const paymentsFrom = ` FROM x402_payments p JOIN tokens t ON t.chain_id = p.chain_id AND t.contract = p.token_contract`

func scanPayment(row pgx.Row) (Payment, error) {
	var p Payment
	var amount string
	err := row.Scan(&p.ID, &p.Status, &p.ChainID, &p.Token, &p.Symbol, &p.Decimals, &amount, &p.Payer, &p.PayTo,
		&p.Resource.URL, &p.Resource.Description, &p.TxHash, &p.Failure, &p.Store, &p.Live, &p.CreatedAt, &p.SettledAt)
	p.Amount, _ = new(big.Int).SetString(amount, 10)
	return p, err
}

// Pay checks the agent's payment against Forwend's own requirements for the price, has the facilitator verify it,
// and reserves its nonce, so one signature pays once. The same key and request answers the same payment again.
func (s *Service) Pay(ctx context.Context, c Caller, key string, r PayRequest) (Payment, bool, error) {
	if c.Stores != nil && !slices.Contains(c.Stores, c.Store) {
		return Payment{}, false, ErrNotFound
	}
	if err := checkResource(r.Resource); err != nil {
		return Payment{}, false, err
	}
	hash := sha256.Sum256(fmt.Appendf(nil, "%t|%q|%q|%q|%q|%q|%q", c.Live, c.Store, r.Signature, r.Price, r.Resource.URL,
		r.Resource.Description, r.Resource.MimeType))
	if p, err := s.replay(ctx, c, key, hash[:]); !errors.Is(err, ErrNotFound) {
		return p, true, err
	}
	payload, err := decode(r.Signature)
	if err != nil {
		return Payment{}, false, err
	}
	options, err := s.options(ctx, c, r.Price)
	if err != nil {
		return Payment{}, false, err
	}
	o, err := match(options, payload, s.now())
	if err != nil {
		return Payment{}, false, err
	}
	// The facilitator gets the payload as Forwend read and checked it, never the agent's own bytes, which a parser
	// that reads keys another way could read as another payment.
	a := payload.Payload.Authorization
	checked, err := json.Marshal(map[string]any{"x402Version": Version, "accepted": o.Requirements,
		"payload": map[string]any{"signature": payload.Payload.Signature, "authorization": a}})
	if err != nil {
		return Payment{}, false, err
	}
	if err := s.facilitator.verify(ctx, checked, o.Requirements); err != nil {
		return Payment{}, false, err
	}
	var id, store string
	var createdAt time.Time
	payer, payTo := strings.ToLower(a.From), o.wallet
	err = s.pool.QueryRow(ctx, `INSERT INTO x402_payments (profile_id, store_id, livemode, chain_id, token_contract, payer,
		    pay_to, amount, nonce, resource, description, payload, requirements, status, idempotency_key, request_hash)
		VALUES ($1, nullif($2, '')::uuid, $3, $4, $5, $6, $7, $8::numeric, $9, $10, $11, $12, $13, 'verified', $14, $15)
		RETURNING id::text, created_at, coalesce(store_id::text, '')`, c.ProfileID, c.Store, c.Live, o.chainID, o.token,
		payer, payTo, o.Amount, strings.ToLower(a.Nonce), r.Resource.URL, r.Resource.Description, checked,
		o.Requirements, key, hash[:]).Scan(&id, &createdAt, &store)
	// A retry of this request beside the first breaks both unique rules, and Postgres may name either.
	var unique *pgconn.PgError
	if errors.As(err, &unique) && unique.Code == "23505" {
		if p, err := s.replay(ctx, c, key, hash[:]); !errors.Is(err, ErrNotFound) {
			return p, true, err
		}
		return Payment{}, false, ErrUsed
	}
	if err != nil {
		return Payment{}, false, fmt.Errorf("record agent payment: %w", err)
	}
	amount, _ := new(big.Int).SetString(o.Amount, 10)
	return Payment{
		ID:        id,
		Status:    Verified,
		ChainID:   o.chainID,
		Token:     o.token,
		Symbol:    o.symbol,
		Decimals:  o.decimals,
		Amount:    amount,
		Payer:     payer,
		PayTo:     payTo,
		Resource:  Resource{URL: r.Resource.URL, Description: r.Resource.Description},
		Store:     store,
		Live:      c.Live,
		CreatedAt: createdAt,
	}, false, nil
}

func (s *Service) replay(ctx context.Context, c Caller, key string, hash []byte) (Payment, error) {
	var id string
	var stored []byte
	err := s.pool.QueryRow(ctx, `SELECT id::text, request_hash FROM x402_payments WHERE profile_id = $1
		AND idempotency_key = $2`, c.ProfileID, key).Scan(&id, &stored)
	if errors.Is(err, pgx.ErrNoRows) {
		return Payment{}, ErrNotFound
	}
	if err != nil {
		return Payment{}, fmt.Errorf("read agent payment: %w", err)
	}
	if !bytes.Equal(stored, hash) {
		return Payment{}, ErrConflict
	}
	p, err := s.get(ctx, s.pool, c, id)
	if errors.Is(err, ErrNotFound) {
		return Payment{}, ErrConflict
	}
	return p, err
}

func checkResource(r Resource) error {
	u, err := url.Parse(r.URL)
	if err != nil || u.Scheme != "https" && u.Scheme != "http" || u.Host == "" || len(r.URL) > 2048 {
		return fmt.Errorf("%w: resource.url must be the absolute http or https URL the agent asked for", ErrInvalid)
	}
	if len([]rune(r.Description)) > 500 || len(r.MimeType) > 100 {
		return fmt.Errorf("%w: resource.description is at most 500 characters, mimeType at most 100", ErrInvalid)
	}
	return nil
}

// decode reads a PAYMENT-SIGNATURE value: base64 of the payload's JSON.
func decode(header string) (Payload, error) {
	invalid := &InvalidError{Reason: "invalid_payload"}
	if len(header) > 16384 {
		return Payload{}, invalid
	}
	raw, err := base64.StdEncoding.DecodeString(header)
	if err != nil {
		return Payload{}, invalid
	}
	var p Payload
	if err := json.Unmarshal(raw, &p); err != nil || raw[0] != '{' {
		return Payload{}, invalid
	}
	if p.X402Version != Version {
		return Payload{}, &InvalidError{Reason: "invalid_x402_version"}
	}
	a := p.Payload.Authorization
	if !address.MatchString(a.From) || !address.MatchString(a.To) || !decimal.MatchString(a.Value) ||
		!decimal.MatchString(a.ValidAfter) || !decimal.MatchString(a.ValidBefore) || !nonceText.MatchString(a.Nonce) ||
		!signature.MatchString(p.Payload.Signature) || len(p.Payload.Signature) < 132 {
		return Payload{}, invalid
	}
	return p, nil
}

// match finds the option the agent chose. Every field must be the option's; extra may carry more than its domain.
func match(options []option, p Payload, now time.Time) (option, error) {
	chosen, a := p.Accepted, p.Payload.Authorization
	for _, o := range options {
		if chosen.Scheme != o.Scheme || chosen.Network != o.Network || chosen.Amount != o.Amount ||
			!strings.EqualFold(chosen.Asset, o.Asset) || !strings.EqualFold(chosen.PayTo, o.PayTo) ||
			chosen.MaxTimeoutSeconds != o.MaxTimeoutSeconds || chosen.Extra["name"] != o.Extra.Name ||
			chosen.Extra["version"] != o.Extra.Version {
			continue
		}
		after, _ := strconv.ParseInt(a.ValidAfter, 10, 64)
		before, _ := strconv.ParseInt(a.ValidBefore, 10, 64)
		switch {
		case !strings.EqualFold(a.To, o.PayTo):
			return option{}, &InvalidError{Reason: "invalid_exact_evm_payload_recipient_mismatch"}
		case a.Value != o.Amount:
			return option{}, &InvalidError{Reason: "invalid_exact_evm_payload_authorization_value_mismatch"}
		case after > now.Unix():
			return option{}, &InvalidError{Reason: "invalid_exact_evm_payload_authorization_valid_after"}
		// A settle that gets no answer waits for validBefore, so it is at most the timeout ahead, with clock skew.
		case before < now.Add(settleTime).Unix() || before > now.Add(maxValidity).Unix():
			return option{}, &InvalidError{Reason: "invalid_exact_evm_payload_authorization_valid_before"}
		}
		return o, nil
	}
	return option{}, &InvalidError{Reason: "no_matching_requirements"}
}

// Release frees a verified payment whose request failed, so its signature can pay again. A payment the facilitator
// was asked to settle stays: its transfer may have gone out.
func (s *Service) Release(ctx context.Context, c Caller, id string) error {
	p, err := s.get(ctx, s.pool, c, id)
	if err != nil {
		return err
	}
	tag, err := s.pool.Exec(ctx, "DELETE FROM x402_payments WHERE id = $1 AND status = 'verified'", p.ID)
	if err != nil {
		return fmt.Errorf("release agent payment: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrSettled
	}
	return nil
}

type querier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// get finds a payment only within the caller's profile, mode and stores.
func (s *Service) get(ctx context.Context, db querier, c Caller, id string) (Payment, error) {
	var uuid pgtype.UUID
	if uuid.Scan(id) != nil {
		return Payment{}, ErrNotFound
	}
	p, err := scanPayment(db.QueryRow(ctx, `SELECT `+paymentColumns+paymentsFrom+`
		WHERE p.id = $1 AND p.profile_id = $2 AND p.livemode = $3`, uuid, c.ProfileID, c.Live))
	if errors.Is(err, pgx.ErrNoRows) || err == nil && c.Stores != nil && !slices.Contains(c.Stores, p.Store) {
		return Payment{}, ErrNotFound
	}
	if err != nil {
		return Payment{}, fmt.Errorf("read agent payment: %w", err)
	}
	return p, nil
}

const (
	DefaultPage = 50
	MaxPage     = 100
)

type Page struct {
	Payments   []Payment
	NextCursor string // "" on the last page
}

const listSQL = `SELECT ` + paymentColumns + `, p.seq` + paymentsFrom + `
		WHERE p.profile_id = $1 AND p.status IN ('settling', 'settled') AND ($2::uuid[] IS NULL OR p.store_id = ANY ($2))
		  AND p.livemode = $3 AND p.seq < coalesce($4::bigint, 9223372036854775807)
		ORDER BY p.seq DESC LIMIT $5`

// List is the payments of the caller's mode and stores whose money moved or may be moving, newest first.
func (s *Service) List(ctx context.Context, c Caller, cursor string, limit int) (Page, error) {
	if limit < 1 || limit > MaxPage {
		return Page{}, fmt.Errorf("%w: limit must be 1 to %d", ErrInvalid, MaxPage)
	}
	var before *int64
	if cursor != "" {
		n, err := strconv.ParseInt(cursor, 10, 64)
		if err != nil || n < 1 {
			return Page{}, fmt.Errorf("%w: cursor is not one this API returned", ErrInvalid)
		}
		before = &n
	}
	rows, err := s.pool.Query(ctx, listSQL, c.ProfileID, c.Stores, c.Live, before, limit+1)
	if err != nil {
		return Page{}, fmt.Errorf("list agent payments: %w", err)
	}
	defer rows.Close()
	var page Page
	var seqs []int64
	for rows.Next() {
		var p Payment
		var amount string
		var seq int64
		if err := rows.Scan(&p.ID, &p.Status, &p.ChainID, &p.Token, &p.Symbol, &p.Decimals, &amount, &p.Payer,
			&p.PayTo, &p.Resource.URL, &p.Resource.Description, &p.TxHash, &p.Failure, &p.Store, &p.Live,
			&p.CreatedAt, &p.SettledAt, &seq); err != nil {
			return Page{}, fmt.Errorf("list agent payments: %w", err)
		}
		p.Amount, _ = new(big.Int).SetString(amount, 10)
		page.Payments, seqs = append(page.Payments, p), append(seqs, seq)
	}
	if err := rows.Err(); err != nil {
		return Page{}, fmt.Errorf("list agent payments: %w", err)
	}
	if len(page.Payments) > limit {
		page.Payments = page.Payments[:limit]
		page.NextCursor = strconv.FormatInt(seqs[limit-1], 10)
	}
	return page, nil
}
