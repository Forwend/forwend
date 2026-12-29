package auth

import (
	"context"
	"errors"
	"fmt"
	"regexp"

	"github.com/jackc/pgx/v5"
)

// ErrRecordNotFound also covers another person's record and one the caller's role can't read, so nobody can probe ids.
var ErrRecordNotFound = errors.New("record not found")

// Record is the profile that holds a record. Livemode is nil for one that has no mode.
type Record struct {
	ProfileID string
	Livemode  *bool
}

var (
	invoiceID = regexp.MustCompile(`^0x[0-9a-fA-F]{64}$`)
	uuid      = regexp.MustCompile(`^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$`)
)

const invoiceRecord = `SELECT profile_id::text, coalesce(store_id::text, ''),
	(SELECT livemode FROM chains c WHERE c.chain_id = invoices.chain_id) FROM invoices WHERE id = lower($1) AND `

// recordKinds are the app's record pages: what reading one takes, its id's shape, and its profile, store and mode.
var recordKinds = map[string]struct {
	read  Permission
	id    *regexp.Regexp
	query string
}{
	"invoices": {InvoicesRead, invoiceID, invoiceRecord + "number IS NOT NULL"},
	"payments": {InvoicesRead, invoiceID, invoiceRecord + "main_id IS NULL"},
	"links": {InvoicesRead, uuid,
		"SELECT profile_id::text, coalesce(store_id::text, ''), livemode FROM payment_links WHERE id = $1"},
	"jobs":    {Jobs, uuid, "SELECT profile_id::text, '', livemode FROM jobs WHERE id = $1"},
	"clients": {ClientsRead, uuid, "SELECT profile_id::text, '', NULL::boolean FROM clients WHERE id = $1"},
	"stores":  {StoresRead, uuid, "SELECT profile_id::text, id::text, NULL::boolean FROM stores WHERE id = $1"},
}

// FindRecord finds which of the person's profiles holds a record, in any mode, within what their role reads there.
func (s *Service) FindRecord(ctx context.Context, privyUserID, kind, id string) (Record, error) {
	k, ok := recordKinds[kind]
	if !ok || !k.id.MatchString(id) {
		return Record{}, ErrRecordNotFound
	}
	var found Record
	var store string
	err := s.pool.QueryRow(ctx, k.query, id).Scan(&found.ProfileID, &store, &found.Livemode)
	if errors.Is(err, pgx.ErrNoRows) {
		return Record{}, ErrRecordNotFound
	}
	if err != nil {
		return Record{}, fmt.Errorf("find record: %w", err)
	}
	access, err := s.CheckAccess(ctx, privyUserID, found.ProfileID)
	if errors.Is(err, ErrForbidden) || err == nil &&
		(!access.Can(k.read) || StoreScoped(k.read) && !access.InStores(store)) {
		return Record{}, ErrRecordNotFound
	}
	if err != nil {
		return Record{}, err
	}
	return found, nil
}
