// Command api serves the public and dashboard HTTP API. It holds no private keys.
package main

import (
	"context"
	"fmt"
	"log/slog"
	"maps"
	"net"
	"net/http"
	"os"
	"os/signal"
	"slices"
	"syscall"
	"time"

	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/forwend/forwend/apps/backend/internal/address"
	"github.com/forwend/forwend/apps/backend/internal/auth"
	"github.com/forwend/forwend/apps/backend/internal/balance"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/config"
	"github.com/forwend/forwend/apps/backend/internal/database"
	"github.com/forwend/forwend/apps/backend/internal/email"
	"github.com/forwend/forwend/apps/backend/internal/httpapi"
	"github.com/forwend/forwend/apps/backend/internal/intents"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
	"github.com/forwend/forwend/apps/backend/internal/ledger"
	"github.com/forwend/forwend/apps/backend/internal/notify"
	"github.com/forwend/forwend/apps/backend/internal/privy"
	"github.com/forwend/forwend/apps/backend/internal/reauth"
	"github.com/forwend/forwend/apps/backend/internal/settlement"
	"github.com/forwend/forwend/apps/backend/internal/x402"
)

func main() {
	if err := run(); err != nil {
		slog.Error("api stopped", "err", err)
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	cfg, err := config.LoadAPI()
	if err != nil {
		return err
	}
	pool, err := database.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	if err := database.Migrate(ctx, cfg.DatabaseURL); err != nil {
		return err
	}
	if cfg.EnableTestnetUSDC {
		if err := chain.EnableTestnetTokens(ctx, pool); err != nil {
			return err
		}
	}
	if len(cfg.EnableMainnets) > 0 {
		if err := chain.EnableMainnets(ctx, pool, cfg.EnableMainnets); err != nil {
			return err
		}
	}
	specs, err := chain.Specs(ctx, pool, cfg.RPCSecrets, cfg.RPCAllowLoopback)
	if err != nil {
		return err
	}
	budget, err := chain.NewBudget(ctx, pool, cfg.RPCRate, chain.APIShare)
	if err != nil {
		return err
	}
	defer budget.Close()

	err = chain.CheckEnabled(ctx, pool, specs, cfg.RPCRate, func(ctx context.Context, id uint64, r chain.RPCs) error {
		return address.FactoryDeployed(ctx, id, ethclient.NewClient(r.Client))
	}, budget)
	if err != nil {
		return err
	}
	balances := balance.NewChainReader(specs, cfg.RPCRate, budget)
	balances.Recorded = func(ctx context.Context, chainID uint64) (chain.Block, time.Time, error) {
		return ledger.HeadAndScan(ctx, pool, chainID)
	}
	defer balances.Close()

	verifier, err := auth.NewVerifier(ctx, cfg.PrivyAppID, cfg.PrivyJWKSURL, &http.Client{Timeout: 10 * time.Second})
	if err != nil {
		return err
	}
	users := privy.NewClient(cfg.PrivyAppID, cfg.PrivyAppSecret, "")
	sender, site := notify.FromConfig(cfg.Email)
	codes := reauth.NewService(pool, sender, func(code string) (email.Message, error) {
		return notify.CodeMessage(site, code, reauth.CodeTTL)
	}, cfg.CodesPerHour)
	var crossChain *intents.Client // none with CROSSCHAIN_OFF: no new quote
	if !cfg.CrossChainOff {
		crossChain = intents.NewClient(cfg.OneClick.URL, cfg.OneClick.Key, cfg.RPCAllowLoopback)
		if cfg.OneClick.Signer != "" {
			crossChain.Signer = cfg.OneClick.Signer // a test's fake 1Click
		}
	}
	var facilitator *x402.Facilitator // none without X402_FACILITATOR_URL: agent payments answer 503
	if cfg.X402.FacilitatorURL != "" {
		if facilitator, err = x402.NewFacilitator(cfg.X402.FacilitatorURL, cfg.X402.CDPKeyID, cfg.X402.CDPKeySecret,
			cfg.RPCAllowLoopback); err != nil {
			return err
		}
	}
	quotes := settlement.NewQuotes(balances.Client)
	go quotes.Keep(ctx, slices.Sorted(maps.Keys(specs)))
	server := &http.Server{
		Addr: cfg.Addr,
		Handler: httpapi.NewMux(pool, verifier, users, balances.Read, balances.Client, codes, cfg.PublicWebURL,
			cfg.UserBurst, cfg.WebhookKey, cfg.TrustProxyHeader, invoice.Pricing{Quotes: quotes, Plan: invoice.FeePlan(cfg.Fees)}, crossChain,
			facilitator),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	listener, err := net.Listen("tcp", cfg.Addr)
	if err != nil {
		return fmt.Errorf("listen for HTTP: %w", err)
	}
	slog.Info("api listening", "addr", listener.Addr().String())
	return httpapi.Serve(ctx, server, listener, 10*time.Second)
}
