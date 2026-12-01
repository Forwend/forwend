package x402

import (
	"crypto/ecdsa"
	"crypto/ed25519"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"math/big"
	"strings"
	"testing"
	"time"
)

func TestCDPTokenIsTheJWTCoinbaseChecks(t *testing.T) {
	pub, priv, _ := ed25519.GenerateKey(rand.Reader)
	ec, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	der, _ := x509.MarshalECPrivateKey(ec)
	// An env file keeps the PEM's line breaks as \n.
	pemText := strings.ReplaceAll(string(pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: der})), "\n", `\n`)
	now := time.Unix(1_800_000_000, 0)
	for _, c := range []struct {
		alg, secret string
		valid       func(signing, sig []byte) bool
	}{
		{"EdDSA", base64.StdEncoding.EncodeToString(priv), func(signing, sig []byte) bool {
			return ed25519.Verify(pub, signing, sig)
		}},
		{"ES256", pemText, func(signing, sig []byte) bool {
			digest := sha256.Sum256(signing)
			return len(sig) == 64 && ecdsa.Verify(&ec.PublicKey, digest[:], new(big.Int).SetBytes(sig[:32]),
				new(big.Int).SetBytes(sig[32:]))
		}},
	} {
		key, err := parseCDPKey("organizations/o/apiKeys/k", c.secret)
		if err != nil {
			t.Fatalf("%s: %v", c.alg, err)
		}
		token, err := key.token("POST api.cdp.coinbase.com/platform/v2/x402/settle", now)
		if err != nil {
			t.Fatal(err)
		}
		parts := strings.Split(token, ".")
		var header map[string]string
		var claims map[string]any
		h, _ := base64.RawURLEncoding.DecodeString(parts[0])
		b, _ := base64.RawURLEncoding.DecodeString(parts[1])
		sig, _ := base64.RawURLEncoding.DecodeString(parts[2])
		if json.Unmarshal(h, &header) != nil || json.Unmarshal(b, &claims) != nil {
			t.Fatalf("%s: token %q", c.alg, token)
		}
		if header["alg"] != c.alg || header["kid"] != "organizations/o/apiKeys/k" || header["typ"] != "JWT" ||
			len(header["nonce"]) != 32 {
			t.Fatalf("%s header %v", c.alg, header)
		}
		uris, _ := claims["uris"].([]any)
		if claims["sub"] != "organizations/o/apiKeys/k" || claims["iss"] != "cdp" || claims["nbf"] != float64(now.Unix()) ||
			claims["exp"] != float64(now.Unix()+120) || len(uris) != 1 ||
			uris[0] != "POST api.cdp.coinbase.com/platform/v2/x402/settle" {
			t.Fatalf("%s claims %v", c.alg, claims)
		}
		if !c.valid([]byte(parts[0]+"."+parts[1]), sig) {
			t.Fatalf("%s: signature does not verify", c.alg)
		}
	}
	for _, bad := range []string{"not a key", base64.StdEncoding.EncodeToString(priv[:32]), "-----BEGIN EC PRIVATE KEY-----\nAAAA\n-----END EC PRIVATE KEY-----"} {
		if _, err := parseCDPKey("k", bad); err == nil || strings.Contains(err.Error(), bad) {
			t.Fatalf("secret %q: %v", bad, err)
		}
	}
}
