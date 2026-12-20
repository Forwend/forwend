package profile

import (
	"context"
	"fmt"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/auth"
	"github.com/jackc/pgx/v5"
)

type userState struct {
	profiles    []Profile
	onboardedAt *time.Time
	needEmail   bool
	hasPersonal bool
}

func (s *Service) listUser(ctx context.Context, privyUserID string) (userState, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT p.id::text, p.kind, coalesce(p.name, ''), coalesce(w.address, ''), a.role, p.livemode, p.fees_paid_by,
		       u.onboarded_at, u.login_email IS NULL
		FROM users u
		JOIN (SELECT user_id, id AS profile_id, 'owner' AS role FROM profiles
		      UNION ALL SELECT user_id, profile_id, role FROM profile_members) a ON a.user_id = u.id
		JOIN profiles p ON p.id = a.profile_id
		LEFT JOIN profile_wallets w ON w.profile_id = p.id AND w.chain_family = 'evm'
		WHERE u.privy_user_id = $1 ORDER BY a.role <> 'owner', p.created_at, p.id`, privyUserID)
	if err != nil {
		return userState{}, fmt.Errorf("read profiles: %w", err)
	}
	var state userState
	state.profiles, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (Profile, error) {
		var p Profile
		err := row.Scan(&p.ID, &p.Kind, &p.Name, &p.WalletAddress, &p.Role, &p.Livemode, &p.FeesPaidBy,
			&state.onboardedAt, &state.needEmail)
		if err == nil && p.Kind == Personal && p.Role == string(auth.Owner) {
			state.hasPersonal = true
		}
		return p, err
	})
	if err != nil {
		return userState{}, fmt.Errorf("read profiles: %w", err)
	}
	return state, nil
}

func (s *Service) List(ctx context.Context, privyUserID string) ([]Profile, error) {
	state, err := s.listUser(ctx, privyUserID)
	if err != nil {
		return nil, err
	}
	if len(state.profiles) == 0 {
		return nil, ErrNotSignedUp
	}
	return state.profiles, nil
}
