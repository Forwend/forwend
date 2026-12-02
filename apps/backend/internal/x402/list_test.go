package x402

import (
	"context"
	"strings"
	"testing"

	"github.com/forwend/forwend/apps/backend/internal/database"
	"github.com/forwend/forwend/apps/backend/internal/database/databasetest"
	"github.com/jackc/pgx/v5"
)

// A profile with many test payments and few live ones still reads any live page from the index alone, also in the
// generic plan Postgres switches a cached statement to.
func TestAPageOfAgentPaymentsComesFromItsModesIndex(t *testing.T) {
	ctx := context.Background()
	pool, err := database.Open(ctx, databasetest.Migrated(t, database.Migrate))
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	for _, sql := range []string{"SET LOCAL enable_seqscan = off", "SET LOCAL plan_cache_mode = force_generic_plan",
		"PREPARE list (uuid, uuid[], boolean, bigint, integer) AS " + listSQL} {
		if _, err := tx.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	for _, cursor := range []string{"NULL", "1000"} {
		rows, err := tx.Query(ctx, "EXPLAIN EXECUTE list ('6f9619ff-8b86-4011-b42d-00c04fc964ff', NULL, true, "+
			cursor+", 51)")
		if err != nil {
			t.Fatal(err)
		}
		lines, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			t.Fatal(err)
		}
		plan := strings.Join(lines, "\n")
		cond := plan[strings.Index(plan, "Index Cond"):]
		if !strings.Contains(plan, "Index Scan using x402_payments_by_mode on x402_payments") ||
			strings.Contains(plan, "Sort") || !strings.Contains(cond[:strings.Index(cond, "\n")], "livemode") ||
			!strings.Contains(cond[:strings.Index(cond, "\n")], "seq <") || strings.Contains(filters(plan), "seq") ||
			strings.Contains(filters(plan), "livemode") {
			t.Fatalf("cursor %s: the page is not read through the mode's index alone:\n%s", cursor, plan)
		}
	}
}

// filters is the plan's Filter lines: a store key's store may stay one, read after the index.
func filters(plan string) string {
	var out []string
	for _, line := range strings.Split(plan, "\n") {
		if strings.Contains(line, "Filter:") {
			out = append(out, line)
		}
	}
	return strings.Join(out, "\n")
}
