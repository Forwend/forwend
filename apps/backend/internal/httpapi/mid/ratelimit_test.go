package mid

import (
	"math"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestAnEmptyBucketThatDoesNotRefillWaitsOnEveryCPU(t *testing.T) {
	for _, rate := range []float64{0, 1e-12} {
		b := NewBuckets(rate, 1)
		if wait := b.Wait("k"); wait != 0 {
			t.Fatalf("rate %v, first request: wait %v", rate, wait)
		}
		if wait := b.Wait("k"); wait != time.Duration(math.MaxInt64) {
			t.Fatalf("rate %v, empty: wait %v, want the longest", rate, wait)
		}
	}
}

func TestMadeUpKeysShareOneBucket(t *testing.T) {
	b := NewBuckets(0.001, 1)
	for i := range MaxKeys {
		if wait := b.Wait(strconv.Itoa(i)); wait != 0 {
			t.Fatalf("key %d: wait %v", i, wait)
		}
	}
	if wait := b.Wait("past the cap"); wait != 0 {
		t.Fatalf("the first key past the cap: wait %v", wait)
	}
	if wait := b.Wait("past the cap too"); wait == 0 {
		t.Error("a second key past the cap got its own bucket")
	}
	if wait := b.Wait(strings.Repeat("x", MaxKeyLen+1)); wait == 0 {
		t.Error("a key over MaxKeyLen got its own bucket")
	}
	if got := b.len(); got > MaxKeys+1 {
		t.Errorf("%d buckets held, want at most %d", got, MaxKeys+1)
	}
}

func TestSweepShrinksShardAfterBurst(t *testing.T) {
	b := NewBuckets(1, 1)
	now := time.Now()
	s := &b.shards[0]
	s.mu.Lock()
	for i := range 300 {
		at := now.Add(-2 * time.Minute)
		if i < 10 {
			at = now // still draining, survives sweep
		}
		s.m["k"+strconv.Itoa(i)] = bucket{tokens: 0, at: at}
	}
	s.peak = 300
	b.count.Store(300)
	s.swept = now.Add(-2 * time.Minute)
	b.sweep(s, now)
	if len(s.m) != 10 || s.peak != 10 || b.count.Load() != 10 {
		t.Fatalf("after partial sweep: len=%d peak=%d count=%d, want 10", len(s.m), s.peak, b.count.Load())
	}
	b.sweep(s, now.Add(2*time.Minute))
	if len(s.m) != 0 || s.peak != 0 || b.count.Load() != 0 {
		t.Fatalf("after full sweep: len=%d peak=%d count=%d, want 0", len(s.m), s.peak, b.count.Load())
	}
	s.mu.Unlock()

	var wg sync.WaitGroup
	for i := range 16 {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			for j := range 50 {
				b.Wait("u-" + strconv.Itoa(id) + "-" + strconv.Itoa(j))
			}
		}(i)
	}
	wg.Wait()
}
