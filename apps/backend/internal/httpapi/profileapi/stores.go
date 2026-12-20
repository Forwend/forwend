package profileapi

import (
	"bytes"
	"container/list"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/auth"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/mid"
	"github.com/forwend/forwend/apps/backend/internal/profile"
)

const logoCacheBytes = 16 << 20

type logoCacheEntry struct {
	key  string
	data []byte
}

type logoCache struct {
	mu       sync.Mutex
	maxBytes int
	size     int
	order    *list.List
	entries  map[string]*list.Element
}

func newLogoCache(maxBytes int) *logoCache {
	return &logoCache{maxBytes: maxBytes, order: list.New(), entries: make(map[string]*list.Element)}
}

func (c *logoCache) get(key string) ([]byte, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	el, ok := c.entries[key]
	if !ok {
		return nil, false
	}
	c.order.MoveToFront(el)
	return el.Value.(*logoCacheEntry).data, true
}

func (c *logoCache) put(key string, data []byte) {
	if len(data) == 0 || len(data) > c.maxBytes {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if el, ok := c.entries[key]; ok {
		entry := el.Value.(*logoCacheEntry)
		c.size += len(data) - len(entry.data)
		entry.data = data
		c.order.MoveToFront(el)
	} else {
		el := c.order.PushFront(&logoCacheEntry{key: key, data: data})
		c.entries[key] = el
		c.size += len(data)
	}
	for c.size > c.maxBytes {
		back := c.order.Back()
		if back == nil {
			break
		}
		entry := back.Value.(*logoCacheEntry)
		c.order.Remove(back)
		delete(c.entries, entry.key)
		c.size -= len(entry.data)
	}
}

func listStores(profiles *profile.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		list, err := profiles.Stores(r.Context(), r.PathValue("profileId"))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := struct {
			Stores []storeJSON `json:"stores"`
		}{Stores: []storeJSON{}}
		access := mid.ProfileAccess(r)
		for _, s := range list {
			if access.InStores(s.ID) {
				out.Stores = append(out.Stores, toStoreJSON(s))
			}
		}
		httpio.WriteJSON(w, http.StatusOK, out)
	}
}

func getStore(profiles *profile.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		s, err := profiles.Store(r.Context(), r.PathValue("profileId"), r.PathValue("storeId"))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		httpio.WriteJSON(w, http.StatusOK, toStoreJSON(s))
	}
}

func putStore(profiles *profile.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var body storeBody
		if err := httpio.DecodeJSON(w, r, &body); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		if _, _, err := profiles.SaveStore(r.Context(), r.PathValue("profileId"), r.PathValue("storeId"),
			profile.StoreDetails{Name: body.Name, DefaultExpiresIn: body.DefaultExpiresIn,
				AllowedOrigins: body.AllowedOrigins, BrandColor: body.BrandColor, TokensOff: toPairs(body.TokensOff),
				TokensFixed: !mid.ProfileAccess(r).Can(auth.TokensWrite)}); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

// The body is the image itself, a PNG or JPEG.
func putStoreLogo(profiles *profile.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		// One byte over the limit is enough for SaveStoreLogo to refuse it.
		upload, err := io.ReadAll(io.LimitReader(r.Body, profile.MaxLogoBytes+1))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		if _, err := profiles.SaveStoreLogo(r.Context(), r.PathValue("profileId"), r.PathValue("storeId"),
			upload); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

func deleteStoreLogo(profiles *profile.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if _, err := profiles.DeleteStoreLogo(r.Context(), r.PathValue("profileId"), r.PathValue("storeId")); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

// Public: the API encoded the PNG itself, and the policy keeps a browser from running anything in it.
func getStoreLogo(profiles *profile.Service, cache *logoCache) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		storeID := r.PathValue("storeId")
		sha256Hex, at, err := profiles.StoreLogoMeta(r.Context(), storeID)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		etag := ""
		if sha256Hex != "" {
			etag = `"` + sha256Hex + `"`
		}
		v := r.URL.Query().Get("v")
		setHeaders := func() {
			if etag != "" {
				w.Header().Set("ETag", etag)
			}
			w.Header().Set("Cache-Control", logoCacheControl(v, at))
			w.Header().Set("Content-Security-Policy", "default-src 'none'")
			if !at.IsZero() {
				w.Header().Set("Last-Modified", at.UTC().Format(http.TimeFormat))
			}
		}
		if r.Method == http.MethodGet || r.Method == http.MethodHead {
			if inm := r.Header.Get("If-None-Match"); inm != "" {
				if etag != "" && ifNoneMatch(inm, etag) {
					setHeaders()
					w.WriteHeader(http.StatusNotModified)
					return
				}
			} else if ims := r.Header.Get("If-Modified-Since"); ims != "" && !at.IsZero() {
				if t, err := http.ParseTime(ims); err == nil && !at.Truncate(time.Second).After(t) {
					setHeaders()
					w.WriteHeader(http.StatusNotModified)
					return
				}
			}
		}
		var logo []byte
		var ok bool
		if sha256Hex != "" {
			logo, ok = cache.get(storeID + ":" + sha256Hex)
		}
		if !ok {
			logo, at, err = profiles.StoreLogo(r.Context(), storeID)
			if err != nil {
				httpio.WriteError(w, r, err)
				return
			}
			sum := sha256.Sum256(logo)
			actualHex := hex.EncodeToString(sum[:16])
			etag = `"` + actualHex + `"`
			cache.put(storeID+":"+actualHex, logo)
		}
		setHeaders()
		w.Header().Set("Content-Type", "image/png")
		http.ServeContent(w, r, "", at, bytes.NewReader(logo))
	}
}

func logoCacheControl(v string, at time.Time) string {
	// Wait 2s past logo_at so two uploads in the same second cannot pin the first logo for a year.
	if !at.IsZero() && v != "" && time.Since(at) >= 2*time.Second &&
		(v == strconv.FormatInt(at.UnixMilli(), 10) || v == strconv.FormatInt(at.Truncate(time.Second).UnixMilli(), 10)) {
		return "public, max-age=31536000, immutable"
	}
	return "public, max-age=300"
}

func ifNoneMatch(header, etag string) bool {
	s := strings.TrimSpace(header)
	if s == "" {
		return false
	}
	if s == "*" {
		return true
	}
	want := strings.TrimPrefix(etag, "W/")
	for s != "" {
		s = strings.TrimLeft(s, " \t,")
		if s == "" {
			break
		}
		if s[0] == '*' {
			return true
		}
		if strings.HasPrefix(s, "W/") {
			s = s[2:]
		}
		if len(s) == 0 || s[0] != '"' {
			break
		}
		end := strings.IndexByte(s[1:], '"')
		if end < 0 {
			break
		}
		if s[:end+2] == want {
			return true
		}
		s = s[end+2:]
	}
	return false
}
