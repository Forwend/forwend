package x402

import (
	"crypto/ecdsa"
	"crypto/ed25519"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"strings"
	"time"
)

// cdpKey is a Coinbase CDP API key: an Ed25519 key (base64 of its 64 bytes) or a P-256 EC key in PEM.
type cdpKey struct {
	id string
	ed ed25519.PrivateKey
	ec *ecdsa.PrivateKey
}

// The error never holds the secret.
var errCDPKey = errors.New("CDP_API_KEY_SECRET is neither an Ed25519 key in base64 nor an EC P-256 key in PEM")

func parseCDPKey(id, secret string) (*cdpKey, error) {
	// A PEM in an env file often has its line breaks written as \n.
	if block, _ := pem.Decode([]byte(strings.ReplaceAll(secret, `\n`, "\n"))); block != nil {
		key, err := x509.ParseECPrivateKey(block.Bytes)
		if err != nil {
			parsed, perr := x509.ParsePKCS8PrivateKey(block.Bytes)
			key, _ = parsed.(*ecdsa.PrivateKey)
			if perr != nil || key == nil {
				return nil, errCDPKey
			}
		}
		if key.Curve != elliptic.P256() {
			return nil, errCDPKey
		}
		return &cdpKey{id: id, ec: key}, nil
	}
	raw, err := base64.StdEncoding.DecodeString(secret)
	if err != nil || len(raw) != ed25519.PrivateKeySize {
		return nil, errCDPKey
	}
	return &cdpKey{id: id, ed: ed25519.PrivateKey(raw)}, nil
}

// token is the bearer JWT for one request, "METHOD host/path", valid for 2 minutes, as CDP's own SDKs build it.
func (k *cdpKey) token(uri string, now time.Time) (string, error) {
	nonce := make([]byte, 16)
	if _, err := rand.Read(nonce); err != nil {
		return "", err
	}
	alg := "EdDSA"
	if k.ec != nil {
		alg = "ES256"
	}
	header, err := json.Marshal(map[string]string{"alg": alg, "kid": k.id, "typ": "JWT", "nonce": hex.EncodeToString(nonce)})
	if err != nil {
		return "", err
	}
	claims, err := json.Marshal(map[string]any{"sub": k.id, "iss": "cdp", "iat": now.Unix(), "nbf": now.Unix(),
		"exp": now.Add(2 * time.Minute).Unix(), "uris": []string{uri}})
	if err != nil {
		return "", err
	}
	signing := base64.RawURLEncoding.EncodeToString(header) + "." + base64.RawURLEncoding.EncodeToString(claims)
	var signature []byte
	if k.ec != nil {
		digest := sha256.Sum256([]byte(signing))
		r, s, err := ecdsa.Sign(rand.Reader, k.ec, digest[:])
		if err != nil {
			return "", err
		}
		signature = append(r.FillBytes(make([]byte, 32)), s.FillBytes(make([]byte, 32))...)
	} else {
		signature = ed25519.Sign(k.ed, []byte(signing))
	}
	return signing + "." + base64.RawURLEncoding.EncodeToString(signature), nil
}
