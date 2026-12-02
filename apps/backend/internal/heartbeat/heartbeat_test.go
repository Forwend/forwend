package heartbeat_test

import (
	"context"
	"testing"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/database"
	"github.com/forwend/forwend/apps/backend/internal/database/databasetest"
	"github.com/forwend/forwend/apps/backend/internal/heartbeat"
)

func TestABeatIsRecordedAtMostOncePerInterval(t *testing.T) {
	ctx := context.Background()
	pool, err := database.Open(ctx, databasetest.Migrated(t, database.Migrate))
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	seen := func() time.Time {
		t.Helper()
		var at time.Time
		if err := pool.QueryRow(ctx, "SELECT seen_at FROM service_heartbeats WHERE service = $1",
			heartbeat.Signer).Scan(&at); err != nil {
			t.Fatal(err)
		}
		return at
	}
	h := heartbeat.New(pool, heartbeat.Signer)
	h.Beat(ctx)
	first := seen()
	if _, err := pool.Exec(ctx, "UPDATE service_heartbeats SET seen_at = seen_at - interval '1 hour'"); err != nil {
		t.Fatal(err)
	}
	h.Beat(ctx) // within the interval: no write
	if got := seen(); !got.Equal(first.Add(-time.Hour)) {
		t.Fatalf("a beat within the interval wrote %v", got)
	}
	heartbeat.New(pool, heartbeat.Signer).Beat(ctx) // a restarted service beats at once
	if got := seen(); !got.After(first.Add(-time.Minute)) {
		t.Fatalf("a restarted service's first beat: %v", got)
	}
}

func TestAServiceTurnedOffClearsItsBeat(t *testing.T) {
	ctx := context.Background()
	pool, err := database.Open(ctx, databasetest.Migrated(t, database.Migrate))
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	heartbeat.New(pool, heartbeat.Email).Beat(ctx)
	heartbeat.Off(ctx, pool, heartbeat.Email)
	var n int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM service_heartbeats").Scan(&n); err != nil || n != 0 {
		t.Fatalf("%d beats left, %v; want none", n, err)
	}
}
