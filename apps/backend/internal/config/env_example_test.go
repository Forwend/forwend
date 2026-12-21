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

// Each process gets only the secrets it uses, so a hacked one can't spend another's (R-148).
func TestWithEnvGivesEachProcessOnlyItsSecrets(t *testing.T) {
	script, err := os.ReadFile("../../scripts/with-env.sh")
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir() // without a .env, so no real secret is loaded
	if err := os.Mkdir(filepath.Join(dir, "scripts"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "scripts/with-env.sh"), script, 0o600); err != nil {
		t.Fatal(err)
	}
	secrets := []string{"CDP_API_KEY_ID", "CDP_API_KEY_SECRET", "COINGECKO_API_KEY", "EXECUTOR_PRIVATE_KEY",
		"ONECLICK_API_KEY", "PRIVY_APP_SECRET", "RESEND_API_KEY", "WEBHOOK_SECRET_KEY"}
	for process, want := range map[string]string{
		"api":      "CDP_API_KEY_ID CDP_API_KEY_SECRET ONECLICK_API_KEY PRIVY_APP_SECRET RESEND_API_KEY WEBHOOK_SECRET_KEY",
		"worker":   "COINGECKO_API_KEY ONECLICK_API_KEY RESEND_API_KEY",
		"signer":   "EXECUTOR_PRIVATE_KEY",
		"webhooks": "WEBHOOK_SECRET_KEY",
		"ops":      "",
		"canary":   "",
	} {
		cmd := exec.Command("sh", filepath.Join(dir, "scripts/with-env.sh"), "sh", "-c",
			`for name in $SECRETS; do eval "[ -z \"\${$name}\" ]" || printf '%s ' "$name"; done`, "./cmd/"+process)
		cmd.Env = []string{"PATH=" + os.Getenv("PATH"), "SECRETS=" + strings.Join(secrets, " ")}
		for _, name := range secrets {
			cmd.Env = append(cmd.Env, name+"=fake")
		}
		out, err := cmd.CombinedOutput()
		if err != nil {
			t.Fatalf("%s: %v: %s", process, err, out)
		}
		if got := strings.TrimSpace(string(out)); got != want {
			t.Errorf("%s gets %q, want %q", process, got, want)
		}
	}
}
