package mid

import (
	"net/http"
	"net/netip"
	"strings"

	"github.com/forwend/forwend/apps/backend/internal/apikey"
	"github.com/forwend/forwend/apps/backend/internal/auth"
	"github.com/forwend/forwend/apps/backend/internal/privy"
	"github.com/forwend/forwend/apps/backend/internal/reauth"
)

// Modules take Guards from the router, so every module shares one rate limit per user.
type Guards struct {
	SignedIn      func(http.Handler) http.Handler
	Can           func(auth.Permission) func(http.Handler) http.Handler
	FreshSignIn   func(auth.Permission) func(http.Handler) http.Handler // a key never passes
	SigningCheck  func(auth.Permission) func(http.Handler) http.Handler // FreshSignIn, or Privy MFA set up
	FreshSignedIn func(http.Handler) http.Handler
	Payer         func(*http.Request) string // "": callers can't be told apart
}

func NewGuards(verifier *auth.Verifier, owners *auth.Service, keys *apikey.Service, users *privy.Client,
	codes *reauth.Service, userBurst int, trustProxy bool) Guards {
	if userBurst == 0 {
		userBurst = UserBurst
	}
	buckets := NewBuckets(UserRate, float64(userBurst))
	signedIn := func(h http.Handler) http.Handler {
		return RequireUser(verifier, owners, Limit(buckets, SignedInUser, h))
	}
	byKey := func(h http.Handler) http.Handler {
		return RequireKey(keys, Limit(buckets, func(r *http.Request) string { return "key:" + RequestKey(r) }, h))
	}
	can := func(p auth.Permission) func(http.Handler) http.Handler {
		return func(h http.Handler) http.Handler {
			key := byKey(RequireAccess(owners, p, h))
			user := requireUserAccess(verifier, owners, buckets, p, h)
			return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if bearer, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer "); ok && apikey.IsKey(bearer) {
					key.ServeHTTP(w, r)
					return
				}
				user.ServeHTTP(w, r)
			})
		}
	}
	return Guards{
		SignedIn: signedIn,
		Can:      can,
		FreshSignIn: func(p auth.Permission) func(http.Handler) http.Handler {
			return func(h http.Handler) http.Handler { return can(p)(RequireFreshSignIn(users, codes, false, h)) }
		},
		SigningCheck: func(p auth.Permission) func(http.Handler) http.Handler {
			return func(h http.Handler) http.Handler { return can(p)(RequireFreshSignIn(users, codes, true, h)) }
		},
		FreshSignedIn: func(h http.Handler) http.Handler { return signedIn(RequireFreshSignIn(users, codes, false, h)) },
		Payer: func(r *http.Request) string {
			if !trustProxy {
				return ""
			}
			return ForwardedFor(r)
		},
	}
}

// ForwardedFor is the last X-Forwarded-For address, the one our proxy saw; an IPv6 address is its /64.
func ForwardedFor(r *http.Request) string {
	values := r.Header.Values("X-Forwarded-For")
	if len(values) == 0 {
		return ""
	}
	parts := strings.Split(values[len(values)-1], ",")
	ip, err := netip.ParseAddr(strings.TrimSpace(parts[len(parts)-1]))
	if err != nil {
		return ""
	}
	if ip = ip.Unmap(); ip.Is6() {
		return netip.PrefixFrom(ip, 64).Masked().String()
	}
	return ip.String()
}
