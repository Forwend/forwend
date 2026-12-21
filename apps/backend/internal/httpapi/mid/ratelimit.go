package mid

import (
	"hash/maphash"
	"maps"
	"math"
	"net/http"
	"sync"
	"sync/atomic"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
)

// Well above what open tabs send. The edge limits public routes per IP: the api can't trust a payer's IP.
const UserRate, UserBurst = 2, 60

func Everyone(*http.Request) string { return "all" }

// OwnerThenAll spends the owner's own budget before the shared one, so one account can't empty the shared one.
func OwnerThenAll(r *http.Request, owners, all *Buckets) func(owner string) time.Duration {
	return func(owner string) time.Duration {
		if wait := owners.Wait(owner); wait > 0 {
			return wait
		}
		return all.Wait(Everyone(r))
	}
}

// Anyone can make up a public route's key: a longer key, or a new one past MaxKeys, shares the overflow bucket.
const MaxKeys, MaxKeyLen = 100_000, 128

const (
	overflow  = "\x00overflow"
	numShards = 64
)

// Buckets live in each api process, so each replica counts on its own.
type Buckets struct {
	rate, burst float64
	seed        maphash.Seed
	count       atomic.Int64 // non-overflow keys held across all shards
	allSwept    atomic.Int64 // unix nanos of the last cross-shard sweep
	shards      [numShards]bucketShard
}

type bucketShard struct {
	mu    sync.Mutex
	m     map[string]bucket
	peak  int
	swept time.Time
}

type bucket struct {
	tokens float64
	at     time.Time
}

func NewBuckets(rate, burst float64) *Buckets {
	b := &Buckets{rate: rate, burst: burst, seed: maphash.MakeSeed()}
	for i := range b.shards {
		b.shards[i].m = make(map[string]bucket)
	}
	return b
}

func (b *Buckets) shardIndex(key string) uint64 {
	return maphash.String(b.seed, key) & (numShards - 1)
}

func (b *Buckets) Wait(key string) time.Duration {
	now := time.Now()
	if len(key) > MaxKeyLen || key == overflow {
		return b.waitOverflow(now)
	}
	s := &b.shards[b.shardIndex(key)]
	s.mu.Lock()
	b.sweep(s, now)
	k, ok := s.m[key]
	if !ok {
		if !b.reserve() {
			s.mu.Unlock()
			b.sweepAll(now)
			if !b.reserve() {
				return b.waitOverflow(now)
			}
			s.mu.Lock()
			now = time.Now()
			if existing, ok := s.m[key]; ok {
				b.count.Add(-1)
				k = existing
			} else {
				k = bucket{tokens: b.burst, at: now}
			}
		} else {
			k = bucket{tokens: b.burst, at: now}
		}
	}
	k, wait := b.take(k, now)
	s.m[key] = k
	if len(s.m) > s.peak {
		s.peak = len(s.m)
	}
	s.mu.Unlock()
	return wait
}

func (b *Buckets) waitOverflow(now time.Time) time.Duration {
	s := &b.shards[b.shardIndex(overflow)]
	s.mu.Lock()
	b.sweep(s, now)
	k, ok := s.m[overflow]
	if !ok {
		k = bucket{tokens: b.burst, at: now}
	}
	k, wait := b.take(k, now)
	s.m[overflow] = k
	if len(s.m) > s.peak {
		s.peak = len(s.m)
	}
	s.mu.Unlock()
	return wait
}

func (b *Buckets) reserve() bool {
	for {
		c := b.count.Load()
		if c >= MaxKeys {
			return false
		}
		if b.count.CompareAndSwap(c, c+1) {
			return true
		}
	}
}

func (b *Buckets) take(k bucket, now time.Time) (bucket, time.Duration) {
	k.tokens, k.at = min(b.burst, k.tokens+now.Sub(k.at).Seconds()*b.rate), now
	if k.tokens >= 1 {
		k.tokens--
		return k, 0
	}
	// On amd64, converting +Inf or an overflow to a Duration gives the most negative value: wait the longest instead.
	wait := (1 - k.tokens) / b.rate * float64(time.Second)
	if b.rate <= 0 || wait >= math.MaxInt64 {
		return k, time.Duration(math.MaxInt64)
	}
	return k, time.Duration(wait)
}

// Dropping a full bucket loses nothing: a returning key starts full. Call it with s.mu held.
func (b *Buckets) sweep(s *bucketShard, now time.Time) {
	if now.Sub(s.swept) < time.Minute {
		return
	}
	s.swept = now
	var removed int64
	for key, k := range s.m {
		if k.tokens+now.Sub(k.at).Seconds()*b.rate >= b.burst {
			delete(s.m, key)
			if key != overflow {
				removed++
			}
		}
	}
	if removed > 0 {
		b.count.Add(-removed)
	}
	// Reallocate after a burst shrinks so Go releases the oversized map table.
	if len(s.m) == 0 && s.peak > 0 {
		s.m = make(map[string]bucket)
		s.peak = 0
	} else if s.peak >= 256 && len(s.m) <= s.peak/4 {
		fresh := make(map[string]bucket, len(s.m))
		maps.Copy(fresh, s.m)
		s.m = fresh
		s.peak = len(s.m)
	}
}

// sweepAll reclaims expired buckets from unvisited shards at most once per minute.
// Callers must not hold any shard lock.
func (b *Buckets) sweepAll(now time.Time) {
	nowNano := now.UnixNano()
	for {
		last := b.allSwept.Load()
		if last != 0 && nowNano >= last && nowNano-last < int64(time.Minute) {
			return
		}
		if b.allSwept.CompareAndSwap(last, nowNano) {
			break
		}
	}
	for i := range b.shards {
		s := &b.shards[i]
		s.mu.Lock()
		b.sweep(s, now)
		s.mu.Unlock()
	}
}

func (b *Buckets) len() int {
	total := 0
	for i := range b.shards {
		b.shards[i].mu.Lock()
		total += len(b.shards[i].m)
		b.shards[i].mu.Unlock()
	}
	return total
}

func (b *Buckets) allow(w http.ResponseWriter, r *http.Request, key string) bool {
	if wait := b.Wait(key); wait > 0 {
		httpio.WriteError(w, r, &invoice.TooSoonError{Wait: wait})
		return false
	}
	return true
}

func Limit(b *Buckets, key func(*http.Request) string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !b.allow(w, r, key(r)) {
			return
		}
		next.ServeHTTP(w, r)
	})
}
