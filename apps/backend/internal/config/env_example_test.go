package config_test

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// scripts/with-env.sh loads .env with the shell, so a filled-in copy of .env.example must load as one.
func TestEnvExampleLoadsInTheShell(t *testing.T) {
	example, err := os.ReadFile("../../.env.example")
	if err != nil {
		t.Fatal(err)
	}
	filled := strings.Replace(string(example), "\nPRIVY_APP_ID=\n", "\nPRIVY_APP_ID=app\n", 1)
	env := filepath.Join(t.TempDir(), ".env")
	if err := os.WriteFile(env, []byte(filled), 0o600); err != nil {
		t.Fatal(err)
	}
	out, err := exec.Command("sh", "-c", `set -a; . "$1"; printf %s "$PRIVY_JWKS_URL"`, "sh", env).CombinedOutput()
	if err != nil {
		t.Fatalf(".env.example does not load: %v: %s", err, out)
	}
	if got := string(out); got != "https://auth.privy.io/api/v1/apps/app/jwks.json" {
		t.Fatalf("PRIVY_JWKS_URL = %q", got)
	}
}
