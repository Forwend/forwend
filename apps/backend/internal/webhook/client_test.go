package webhook

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"syscall"
	"testing"
	"unicode/utf8"

	"github.com/forwend/forwend/apps/backend/internal/outbound"
)

func TestSignMatchesStandardWebhooksExample(t *testing.T) {
	got := sign([]string{"whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw"}, "msg_p5jXN8AQM9LWM0D4loKWxJek", 1614265330,
		[]byte(`{"test": 2432232314}`))
	if want := "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE="; got != want {
		t.Fatalf("signature %q, want %q", got, want)
	}
}

func TestClientRefusesPrivateAddressesAfterDNS(t *testing.T) {
	hit := false
	srv := httptest.NewTLSServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { hit = true }))
	defer srv.Close()
	port := srv.URL[strings.LastIndex(srv.URL, ":"):]
	for _, url := range []string{srv.URL, "https://localhost" + port, "https://[::1]" + port} {
		req, _ := http.NewRequestWithContext(context.Background(), http.MethodPost, url, nil)
		_, err := Client().Do(req)
		if !errors.Is(err, outbound.ErrNotPublic) || reason(err) != "address not public" {
			t.Errorf("%s: %v, want the address refused", url, err)
		}
	}
	if hit {
		t.Fatal("a refused request reached the server")
	}
}

func TestReasonLeavesOutTheURL(t *testing.T) {
	err := &url.Error{Op: "Post", URL: "https://shop.example.com/hooks?token=receiver-secret",
		Err: errors.New("connection refused")}
	if got := reason(err); got != "connection refused" {
		t.Fatalf("reason %q", got)
	}
}

func TestReasonLeavesOutOurNetwork(t *testing.T) {
	ours := &net.TCPAddr{IP: net.IPv4(10, 0, 3, 7), Port: 41234}
	theirs := &net.TCPAddr{IP: net.IPv4(203, 0, 113, 9), Port: 443}
	for want, err := range map[string]error{
		"lookup shop.example.com: failed": &net.OpError{Op: "dial", Net: "tcp", Err: &net.DNSError{Name: "shop.example.com",
			Err: "read udp 10.0.3.7:41234->10.0.0.2:53: read: connection refused", Server: "10.0.0.2:53"}},
		"broken pipe": &net.OpError{Op: "readfrom", Net: "tcp", Source: ours, Addr: theirs, Err: &net.OpError{Op: "write",
			Net: "tcp", Source: ours, Addr: theirs, Err: os.NewSyscallError("write", syscall.EPIPE)}},
		"no such host": &net.OpError{Op: "dial", Net: "tcp", Err: &net.DNSError{Err: "no such host",
			Name: "shop.example.com", Server: "10.0.0.2:53", IsNotFound: true}},
		"connection reset by peer": &net.OpError{Op: "read", Net: "tcp", Source: ours, Addr: theirs,
			Err: os.NewSyscallError("read", syscall.ECONNRESET)},
	} {
		got := reason(&url.Error{Op: "Post", URL: "https://shop.example.com/", Err: err})
		if strings.Contains(got, "10.0.") || !strings.Contains(got, want) {
			t.Errorf("reason %q: want %q and no address of ours", got, want)
		}
	}
}

func TestReasonIsValidUTF8(t *testing.T) {
	got := reason(&url.Error{Op: "Post", URL: "https://shop.example.com/", Err: errors.New("malformed HTTP status code " +
		strings.Repeat("é", 200))})
	if !utf8.ValidString(got) || len(got) > 300 || !strings.HasPrefix(got, "malformed HTTP status code é") {
		t.Fatalf("reason %q: %d bytes, valid UTF-8 %v", got, len(got), utf8.ValidString(got))
	}
}

func TestClientFollowsNoRedirect(t *testing.T) {
	client := Client()
	client.Transport = nil // the test server is on this machine: only the redirect rule is under test
	followed := false
	target := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { followed = true }))
	defer target.Close()
	srv := httptest.NewServer(http.RedirectHandler(target.URL, http.StatusTemporaryRedirect))
	defer srv.Close()
	resp, err := client.Post(srv.URL, "application/json", nil)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusTemporaryRedirect || followed {
		t.Fatalf("status %d, followed %v; want the 307 itself", resp.StatusCode, followed)
	}
}
