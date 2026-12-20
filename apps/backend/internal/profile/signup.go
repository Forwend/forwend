package profile

import (
	"context"
	"fmt"
	"log/slog"
	"sync"
	"sync/atomic"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/auth"
	"github.com/forwend/forwend/apps/backend/internal/outbox"
	"github.com/jackc/pgx/v5"
)

// RepairBudget bounds all non-personal wallet retries in one signup, so a slow Privy can't stall the app's load.
var RepairBudget = 5 * time.Second

// SignUp is idempotent except for retrying failed wallets; only the personal profile's wallet must succeed.
func (s *Service) SignUp(ctx context.Context, privyUserID string) (profiles []Profile, created bool, err error) {
	profiles, _, created, err = s.signUp(ctx, privyUserID)
	return profiles, created, err
}

func (s *Service) signUp(ctx context.Context, privyUserID string) (profiles []Profile, onboardedAt *time.Time,
	created bool, err error) {
	state, err := s.listUser(ctx, privyUserID)
	if err != nil {
		return nil, nil, false, err
	}
	if !state.hasPersonal {
		err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, "INSERT INTO users (privy_user_id, welcome) VALUES ($1, true) ON CONFLICT DO NOTHING",
				privyUserID); err != nil {
				return fmt.Errorf("insert user: %w", err)
			}
			tag, err := tx.Exec(ctx, `INSERT INTO profiles (user_id, kind) SELECT id, $2 FROM users WHERE privy_user_id = $1
				ON CONFLICT (user_id) WHERE kind = 'personal' DO NOTHING`, privyUserID, Personal)
			if err != nil {
				return fmt.Errorf("insert personal profile: %w", err)
			}
			created = tag.RowsAffected() == 1
			return nil
		})
		if err != nil {
			return nil, nil, false, err
		}
		state, err = s.listUser(ctx, privyUserID)
		if err != nil {
			return nil, nil, false, err
		}
	}
	var missing []Profile
	for _, p := range state.profiles {
		// Only the owner makes a profile's wallet.
		if p.WalletAddress == "" && p.Role == string(auth.Owner) {
			missing = append(missing, p)
		}
	}
	if len(missing) > 0 || state.needEmail {
		repairCtx, cancel := context.WithTimeout(ctx, RepairBudget)
		defer cancel()
		var (
			wg          sync.WaitGroup
			repaired    atomic.Bool
			personalErr error
			loginEmail  string
			emailRead   bool
		)
		for _, p := range missing {
			walletCtx := repairCtx
			if p.Kind == Personal {
				walletCtx = ctx // the personal wallet must exist; it has privy.Timeout of its own
			}
			wg.Go(func() {
				if err := s.ensureWallet(walletCtx, privyUserID, p.ID); err != nil {
					if p.Kind == Personal {
						personalErr = err
						return
					}
					slog.Warn("make profile wallet", "profile", p.ID, "err", err)
					return
				}
				repaired.Store(true)
			})
		}
		if state.needEmail {
			wg.Go(func() {
				address, err := s.wallets.LoginEmail(repairCtx, privyUserID)
				if err != nil {
					slog.Warn("read login email", "err", err)
					return
				}
				loginEmail, emailRead = address, true
			})
		}
		wg.Wait()
		if personalErr != nil {
			return nil, nil, false, personalErr
		}
		if emailRead {
			s.saveLoginEmail(ctx, privyUserID, loginEmail)
		}
		if repaired.Load() {
			state, err = s.listUser(ctx, privyUserID)
			if err != nil {
				return nil, nil, false, err
			}
		}
	}
	return state.profiles, state.onboardedAt, created, nil
}

// Only Privy's verified login email, never one a request names, so nobody can point notifications elsewhere.
func (s *Service) saveLoginEmail(ctx context.Context, privyUserID, address string) {
	if len(address) > 254 || (address != "" && len(address) < 3) {
		address = ""
	}
	if _, err := s.pool.Exec(ctx, `
		WITH u AS (UPDATE users SET login_email = $2 WHERE privy_user_id = $1 AND login_email IS NULL RETURNING id, welcome)
		INSERT INTO outbox_events (kind, user_id, payload) SELECT $3, id, '{}' FROM u WHERE welcome AND $2 <> ''
		ON CONFLICT (user_id) WHERE kind = 'account.welcome' DO NOTHING`, privyUserID, address, outbox.Welcome); err != nil {
		slog.Warn("store login email", "err", err)
	}
}
