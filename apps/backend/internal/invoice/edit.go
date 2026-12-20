package invoice

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/history"
	"github.com/forwend/forwend/apps/backend/internal/profile"
	"github.com/jackc/pgx/v5"
)

const MaxMemo = 2000

var ErrNotEditable = errors.New("invoice details can't change after money was seen or the checkout closed")

// Editable: the first line any time; the second only before money is seen while open.
type Editable struct {
	Memo, ClientEmail, ReturnURL string
	Reference, Note, DueDate     string
}

type Update struct {
	At              time.Time
	Field, From, To string
}

func (s *Service) Edit(ctx context.Context, profileID, id string, e Editable) error {
	e = Editable{strings.TrimSpace(e.Memo), strings.TrimSpace(e.ClientEmail), strings.TrimSpace(e.ReturnURL),
		strings.TrimSpace(e.Reference), strings.TrimSpace(e.Note), strings.TrimSpace(e.DueDate)}
	if !profile.ValidText(e.Memo, MaxMemo, true) {
		return fmt.Errorf("%w: memo must be at most %d characters of plain text", ErrInvalid, MaxMemo)
	}
	if err := (Details{ClientEmail: e.ClientEmail, ReturnURL: e.ReturnURL, Reference: e.Reference, Note: e.Note,
		DueDate: e.DueDate}).check(); err != nil {
		return err
	}
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		// Options first, main row last, in the ledger's lock order; FOR UPDATE also holds off the watcher's inserts.
		rows, err := tx.Query(ctx, `SELECT main_id IS NULL, payment_status = 'open' AND expires_at > $3, expires_at,
			    id, coalesce(store_id::text, ''), coalesce(memo, ''), coalesce(client_email, ''), coalesce(return_url, ''),
			    coalesce(reference, ''), coalesce(note, ''), coalesce(to_char(due_date, 'YYYY-MM-DD'), '')
			FROM invoices WHERE coalesce(main_id, id) = (SELECT coalesce(main_id, id) FROM invoices WHERE id = $1)
			  AND profile_id = $2
			ORDER BY main_id IS NULL, id FOR UPDATE`, strings.ToLower(id), profileID, s.currentTime().Unix())
		if err != nil {
			return fmt.Errorf("lock invoice %s: %w", id, err)
		}
		type row struct {
			Main, Open bool
			ExpiresAt  int64
			ID, Store  string
			Editable
		}
		locked, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (row, error) {
			var w row
			err := r.Scan(&w.Main, &w.Open, &w.ExpiresAt, &w.ID, &w.Store, &w.Memo, &w.ClientEmail, &w.ReturnURL,
				&w.Reference, &w.Note, &w.DueDate)
			return w, err
		})
		if err != nil {
			return fmt.Errorf("lock invoice %s: %w", id, err)
		}
		if len(locked) == 0 {
			return ErrNotFound
		}
		main := locked[len(locked)-1]
		was := main.Editable
		if was == e {
			return nil
		}
		if e.ReturnURL != was.ReturnURL && e.ReturnURL != "" && main.Store != "" {
			store, err := profile.InvoiceStore(ctx, tx, profileID, main.Store)
			if err != nil {
				return err
			}
			if !store.Allows(e.ReturnURL) {
				return fmt.Errorf("%w: returnUrl must start with one of the store's allowed origins", ErrInvalid)
			}
		}
		if was.Reference != e.Reference || was.Note != e.Note || was.DueDate != e.DueDate {
			for _, r := range locked {
				if !r.Open {
					return ErrNotEditable
				}
			}
			var seen bool
			// Dust is the payer's, so a stranger's 0.01 can't stop the owner editing; a 1Click deposit counts as seen.
			if err := tx.QueryRow(ctx, "SELECT "+moneySeenSQL, main.ID).Scan(&seen); err != nil {
				return fmt.Errorf("read invoice %s transfers: %w", main.ID, err)
			}
			if seen {
				return ErrNotEditable
			}
			closes := time.Unix(main.ExpiresAt, 0).UTC().Format(time.DateOnly)
			if e.DueDate != was.DueDate && e.DueDate != "" &&
				(e.DueDate < s.currentTime().UTC().Format(time.DateOnly) || e.DueDate > closes) {
				return fmt.Errorf("%w: dueDate must be between today and %s, the day the checkout closes", ErrInvalid,
					closes)
			}
		}
		if _, err := tx.Exec(ctx, `UPDATE invoices SET memo = nullif($2, ''), client_email = nullif($3, ''),
			return_url = nullif($4, ''), reference = nullif($5, ''), note = nullif($6, ''), due_date = nullif($7, '')::date
			WHERE id = $1`, main.ID, e.Memo, e.ClientEmail, e.ReturnURL, e.Reference, e.Note, e.DueDate); err != nil {
			return fmt.Errorf("edit invoice %s: %w", main.ID, err)
		}
		for _, f := range []struct {
			data     history.Data
			was, now string
		}{{history.Data{Field: "memo"}, was.Memo, e.Memo},
			{history.Data{Field: "clientEmail"}, was.ClientEmail, e.ClientEmail},
			{history.Data{Field: "returnUrl"}, was.ReturnURL, e.ReturnURL},
			{history.Data{Field: "reference"}, was.Reference, e.Reference},
			{history.Data{Field: "note"}, was.Note, e.Note},
			{history.Data{Field: "dueDate", From: was.DueDate, To: e.DueDate}, was.DueDate, e.DueDate}} {
			if f.was == f.now {
				continue
			}
			if err := history.Add(ctx, tx, main.ID, history.Edited, history.Owner, f.data); err != nil {
				return err
			}
		}
		return nil
	})
}

func readUpdatesFor(ctx context.Context, db paymentReader, ids []string) (map[string][]Update, error) {
	rows, err := db.Query(ctx, `SELECT invoice_id, at, data->>'field', coalesce(data->>'from', ''), coalesce(data->>'to', '')
		FROM history_events WHERE invoice_id = ANY($1::text[]) AND kind = $2
		  AND data->>'field' IN ('reference', 'note', 'dueDate')
		ORDER BY invoice_id, id DESC`, ids, history.Edited)
	if err != nil {
		return nil, fmt.Errorf("read invoice updates: %w", err)
	}
	defer rows.Close()
	out := make(map[string][]Update, len(ids))
	for rows.Next() {
		var id string
		var u Update
		if err := rows.Scan(&id, &u.At, &u.Field, &u.From, &u.To); err != nil {
			return nil, fmt.Errorf("read invoice updates: %w", err)
		}
		out[id] = append(out[id], u)
	}
	return out, rows.Err()
}

func updatesFromHistory(events []HistoryEvent) []Update {
	var out []Update
	for _, e := range events {
		if e.Kind == history.Edited && (e.Field == "reference" || e.Field == "note" || e.Field == "dueDate") {
			out = append(out, Update{At: e.At, Field: e.Field, From: e.From, To: e.To})
		}
	}
	return out
}
