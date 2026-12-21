// Package auth checks who calls the API: Privy access tokens verified locally, and access to a profile.
package auth

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"slices"
	"sync"
	"sync/atomic"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

var ErrUnauthorized = errors.New("invalid access token")

// ErrForbidden also covers a profile that does not exist.
var ErrForbidden = errors.New("not allowed for this profile")

var ErrReauthRequired = errors.New("fresh sign-in required")

// FreshWindow must stay under about 55 minutes: Privy keeps a sign-in's token that long before a refresh.
const FreshWindow = 15 * time.Minute

type Token struct {
	User     string // Privy DID
	IssuedAt time.Time
	Session  string // Privy sid: a refresh or a sign-in while signed in keeps it
}

// IsFresh: Privy sets latest_verified_at (signIns) to the iat of a sign-in's token; a refresh leaves it.
func IsFresh(t Token, now time.Time, signIns []int64) bool {
	return now.Sub(t.IssuedAt) <= FreshWindow && slices.Contains(signIns, t.IssuedAt.Unix())
}

// RefetchInterval is the shortest time between two JWKS fetches for unknown kids.
const RefetchInterval = time.Minute

// MaxKeyAge bounds how long a key Privy withdrew still verifies.
const MaxKeyAge = time.Hour

// KeyGrace is how long the last list still verifies while Privy can't be reached; past it, nothing does.
const KeyGrace = 10 * time.Minute

type jwksSnapshot struct {
	byKID     map[string]jwt.VerificationKeySet
	all       jwt.VerificationKeySet
	fetchedAt time.Time // last success
}

func newJWKSSnapshot(keys map[string]*ecdsa.PublicKey, fetchedAt time.Time) *jwksSnapshot {
	byKID := make(map[string]jwt.VerificationKeySet, len(keys))
	all := make([]jwt.VerificationKey, 0, len(keys))
	for id, key := range keys {
		byKID[id] = jwt.VerificationKeySet{Keys: []jwt.VerificationKey{key}}
		all = append(all, key)
	}
	return &jwksSnapshot{
		byKID:     byKID,
		all:       jwt.VerificationKeySet{Keys: all},
		fetchedAt: fetchedAt,
	}
}

func (s *jwksSnapshot) lookup(kid string) (jwt.VerificationKeySet, bool) {
	if s == nil {
		return jwt.VerificationKeySet{}, false
	}
	if kid == "" {
		return s.all, len(s.all.Keys) > 0
	}
	set, ok := s.byKID[kid]
	return set, ok
}

type Verifier struct {
	jwksURL string
	client  *http.Client
	parser  *jwt.Parser
	now     func() time.Time

	snap     atomic.Pointer[jwksSnapshot]
	mu       sync.Mutex
	triedAt  time.Time     // last attempt
	inFlight chan struct{} // non-nil while a JWKS fetch is running
}

func NewVerifier(ctx context.Context, appID, jwksURL string, client *http.Client) (*Verifier, error) {
	if appID == "" {
		return nil, errors.New("empty Privy app ID") // would accept a token with an empty audience
	}
	v := &Verifier{
		jwksURL: jwksURL,
		client:  client,
		now:     time.Now,
		parser: jwt.NewParser(
			jwt.WithValidMethods([]string{jwt.SigningMethodES256.Alg()}),
			jwt.WithIssuer("privy.io"),
			jwt.WithAudience(appID),
			jwt.WithExpirationRequired(),
		),
	}
	keys, err := v.fetch(ctx)
	if err != nil {
		return nil, err
	}
	now := v.now()
	v.snap.Store(newJWKSSnapshot(keys, now))
	v.triedAt = now
	return v, nil
}

// Privy signs identity tokens for the app too (no sid, linked_accounts); they must not work as bearer tokens.
type accessClaims struct {
	jwt.RegisteredClaims
	SessionID      string          `json:"sid"`
	LinkedAccounts json.RawMessage `json:"linked_accounts"`
}

func (v *Verifier) Verify(ctx context.Context, token string) (Token, error) {
	var claims accessClaims
	_, err := v.parser.ParseWithClaims(token, &claims, func(t *jwt.Token) (any, error) {
		kid, _ := t.Header["kid"].(string)
		return v.keysFor(ctx, kid)
	})
	if err != nil {
		return Token{}, fmt.Errorf("%w: %w", ErrUnauthorized, err)
	}
	if claims.Subject == "" {
		return Token{}, fmt.Errorf("%w: no subject", ErrUnauthorized)
	}
	if claims.SessionID == "" || claims.LinkedAccounts != nil {
		return Token{}, fmt.Errorf("%w: not an access token", ErrUnauthorized)
	}
	// No iat reads as the Unix epoch: before any sign-out cutoff, and never fresh.
	t := Token{User: claims.Subject, IssuedAt: time.Unix(0, 0), Session: claims.SessionID}
	if claims.IssuedAt != nil {
		t.IssuedAt = claims.IssuedAt.Time
	}
	return t, nil
}

// keysFor: a token without a kid may match any key. Known fresh keys read lock-free; no lock during the fetch.
func (v *Verifier) keysFor(ctx context.Context, kid string) (jwt.VerificationKeySet, error) {
	now := v.now()
	snap := v.snap.Load()
	if cached, known := snap.lookup(kid); known && now.Sub(snap.fetchedAt) < MaxKeyAge {
		return cached, nil
	}

	for {
		v.mu.Lock()
		now = v.now()
		snap = v.snap.Load()
		cached, known := snap.lookup(kid)
		var age time.Duration
		if snap != nil {
			age = now.Sub(snap.fetchedAt)
		}
		usable := known && age < MaxKeyAge+KeyGrace
		switch {
		case known && age < MaxKeyAge:
			v.mu.Unlock()
			return cached, nil
		case v.inFlight != nil:
			wait := v.inFlight
			v.mu.Unlock()
			select {
			case <-wait:
				continue
			case <-ctx.Done():
				return jwt.VerificationKeySet{}, ctx.Err()
			}
		case now.Sub(v.triedAt) < RefetchInterval:
			// Tried recently: a failed attempt must not count as a fresh list, nor be retried on every request.
			v.mu.Unlock()
			if usable {
				return cached, nil
			}
			return jwt.VerificationKeySet{}, fmt.Errorf("unknown or stale key id %q", kid)
		}
		done := make(chan struct{})
		v.inFlight = done
		v.triedAt = now
		v.mu.Unlock()

		// The fetch is shared: a caller that hangs up must not abort it and waste the slot. The client timeout bounds it.
		keys, err := v.fetch(context.WithoutCancel(ctx))
		v.mu.Lock()
		var next *jwksSnapshot
		if err == nil {
			next = newJWKSSnapshot(keys, v.now())
			v.snap.Store(next)
		}
		v.inFlight = nil
		close(done)
		v.mu.Unlock()
		if err != nil {
			if usable {
				return cached, nil
			}
			return jwt.VerificationKeySet{}, err
		}
		if set, ok := next.lookup(kid); ok {
			return set, nil
		}
		return jwt.VerificationKeySet{}, fmt.Errorf("unknown key id %q", kid)
	}
}

func (v *Verifier) fetch(ctx context.Context) (map[string]*ecdsa.PublicKey, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, v.jwksURL, nil)
	if err != nil {
		return nil, fmt.Errorf("fetch Privy JWKS: %w", err)
	}
	res, err := v.client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("fetch Privy JWKS: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("fetch Privy JWKS: status %d", res.StatusCode)
	}
	var jwks struct {
		Keys []struct{ Kid, Kty, Crv, Alg, Use, X, Y string } `json:"keys"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&jwks); err != nil {
		return nil, fmt.Errorf("read Privy JWKS: %w", err)
	}
	keys := map[string]*ecdsa.PublicKey{}
	for _, k := range jwks.Keys {
		if k.Kty != "EC" || k.Crv != "P-256" || k.Kid == "" || (k.Alg != "" && k.Alg != "ES256") || (k.Use != "" && k.Use != "sig") {
			continue
		}
		x, errX := base64.RawURLEncoding.DecodeString(k.X)
		y, errY := base64.RawURLEncoding.DecodeString(k.Y)
		if errX != nil || errY != nil || len(x) != 32 || len(y) != 32 {
			return nil, fmt.Errorf("read Privy JWKS: bad coordinates for key %q", k.Kid)
		}
		key, err := ecdsa.ParseUncompressedPublicKey(elliptic.P256(), append(append([]byte{4}, x...), y...))
		if err != nil {
			return nil, fmt.Errorf("read Privy JWKS: key %q: %w", k.Kid, err)
		}
		keys[k.Kid] = key
	}
	if len(keys) == 0 {
		return nil, errors.New("read Privy JWKS: no ES256 P-256 signing keys")
	}
	return keys, nil
}
