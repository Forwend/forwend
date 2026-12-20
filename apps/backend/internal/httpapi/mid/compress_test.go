package mid

import (
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestCompressGzipsOnlyForClientsThatAcceptIt(t *testing.T) {
	body := strings.Repeat(`{"invoiceId":"inv_1","title":"Website"},`, 200)
	h := Compress(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Content-Length", strconv.Itoa(len(body)))
		_, _ = io.WriteString(w, body)
	}))
	for _, c := range []struct {
		accept string
		gzip   bool
	}{
		{"gzip, deflate, br", true},
		{"br;q=1.0, GZIP;q=0.5", true},
		{"gzip;q=0", false},
		{"br", false},
		{"", false},
	} {
		req := httptest.NewRequest(http.MethodGet, "/v1/x", nil)
		req.Header.Set("Accept-Encoding", c.accept)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Header().Get("Vary") != "Accept-Encoding" {
			t.Fatalf("%q: Vary %q", c.accept, rec.Header().Get("Vary"))
		}
		got := rec.Body.String()
		if c.gzip {
			if rec.Header().Get("Content-Encoding") != "gzip" || rec.Header().Get("Content-Length") != "" {
				t.Fatalf("%q: headers %v, want gzip with no stale length", c.accept, rec.Header())
			}
			zr, err := gzip.NewReader(rec.Body)
			if err != nil {
				t.Fatalf("%q: %v", c.accept, err)
			}
			plain, err := io.ReadAll(zr)
			if err != nil {
				t.Fatalf("%q: %v", c.accept, err)
			}
			if rec.Body.Len() >= len(body)/5 {
				t.Fatalf("%q: %d bytes on the wire for %d", c.accept, rec.Body.Len(), len(body))
			}
			got = string(plain)
		} else if rec.Header().Get("Content-Encoding") != "" {
			t.Fatalf("%q: Content-Encoding %q", c.accept, rec.Header().Get("Content-Encoding"))
		}
		if got != body {
			t.Fatalf("%q: body changed", c.accept)
		}
	}
}

func TestCompressLeavesEmptyAnswersAlone(t *testing.T) {
	h := Compress(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	req := httptest.NewRequest(http.MethodPost, "/v1/x", nil)
	req.Header.Set("Accept-Encoding", "gzip")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusNoContent || rec.Header().Get("Content-Encoding") != "" || rec.Body.Len() != 0 {
		t.Fatalf("got %d %v %q", rec.Code, rec.Header(), rec.Body.String())
	}
}

func TestCompressLeavesRangeAnswersAlone(t *testing.T) {
	body := strings.Repeat("%PDF-1.7 sample ", 100)
	h := Compress(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.ServeContent(w, r, "invoice.pdf", time.Time{}, strings.NewReader(body))
	}))
	req := httptest.NewRequest(http.MethodGet, "/v1/invoices/x/invoice.pdf", nil)
	req.Header.Set("Accept-Encoding", "gzip")
	req.Header.Set("Range", "bytes=0-99")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusPartialContent || rec.Header().Get("Content-Encoding") != "" || rec.Body.String() != body[:100] {
		t.Fatalf("got %d %v %q", rec.Code, rec.Header(), rec.Body.String())
	}
}
