package apikey

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/auth"
	"github.com/jackc/pgx/v5"
)

const (
	touchWindow   = time.Minute
	maxTouchKeys  = 10_000
	touchSweepKey = "\x00sweep"
)

type Caller struct {
	KeyID, ProfileID string
	Access           auth.Access
}

// Authenticate keeps the key's last use to the minute.
func (s *Service) Authenticate(ctx context.Context, text string) (Caller, error) {
	hash, ok := hashOf(text)
	if !ok {
		return Caller{}, ErrUnknownKey
	}
	var c Caller
	var store string
	var scopes []string
	var live, stale bool
	err := s.pool.QueryRow(ctx, `SELECT id::text, profile_id::text, coalesce(store_id::text, ''), scopes, livemode,
		    last_used_at IS NULL OR last_used_at < now() - interval '1 minute'
		FROM api_keys WHERE secret_hash = $1 AND `+WorkingSQL, hash).Scan(&c.KeyID, &c.ProfileID, &store, &scopes, &live,
		&stale)
	if errors.Is(err, pgx.ErrNoRows) {
		return Caller{}, ErrUnknownKey
	}
	if err != nil {
		return Caller{}, fmt.Errorf("read API key: %w", err)
	}
	if stale {
		now := time.Now()
		if s.claimTouch(c.KeyID, now) {
			if _, err := s.pool.Exec(ctx, "UPDATE api_keys SET last_used_at = now() WHERE id = $1", c.KeyID); err != nil {
				s.releaseTouch(c.KeyID, now)
				return Caller{}, fmt.Errorf("keep API key use: %w", err)
			}
		}
	}
	c.Access.Scopes = []auth.Permission{}
	for _, p := range scopes {
		c.Access.Scopes = append(c.Access.Scopes, auth.Permission(p))
	}
	if store != "" {
		c.Access.Stores = []string{store}
	}
	c.Access.Livemode = &live
	return c, nil
}

// claimTouch coalesces concurrent last_used_at writes for the same key within one minute.
func (s *Service) claimTouch(keyID string, now time.Time) bool {
	s.touchMu.Lock()
	defer s.touchMu.Unlock()
	if s.lastTouch == nil {
		s.lastTouch = map[string]time.Time{}
	}
	prev, exists := s.lastTouch[keyID]
	if exists && now.Sub(prev) < touchWindow {
		return false
	}
	if !exists && len(s.lastTouch) >= maxTouchKeys {
		if lastSweep := s.lastTouch[touchSweepKey]; lastSweep.IsZero() || now.Sub(lastSweep) >= touchWindow {
			for id, at := range s.lastTouch {
				if id != touchSweepKey && now.Sub(at) >= touchWindow {
					delete(s.lastTouch, id)
				}
			}
			s.lastTouch[touchSweepKey] = now
		}
		if len(s.lastTouch) >= maxTouchKeys {
			return true
		}
	}
	s.lastTouch[keyID] = now
	return true
}

func (s *Service) releaseTouch(keyID string, at time.Time) {
	s.touchMu.Lock()
	if s.lastTouch[keyID].Equal(at) {
		delete(s.lastTouch, keyID)
	}
	s.touchMu.Unlock()
}
