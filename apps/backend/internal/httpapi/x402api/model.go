package x402api

import (
	"encoding/base64"
	"encoding/json"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/x402"
)

type payBody struct {
	PaymentSignature string        `json:"paymentSignature"`
	Price            string        `json:"price"`
	Resource         x402.Resource `json:"resource"`
}

type paymentJSON struct {
	PaymentID string `json:"paymentId"`
	Status    string `json:"status"`
	Network   string `json:"network"`
	ChainID   uint64 `json:"chainId"`
	Token     string `json:"token"`
	Symbol    string `json:"symbol"`
	Decimals  int    `json:"decimals"`
	Amount    string `json:"amount"`
	Payer     string `json:"payer"`
	PayTo     string `json:"payTo"`
	Resource  struct {
		URL         string `json:"url"`
		Description string `json:"description"`
	} `json:"resource"`
	TxHash    *string `json:"txHash"`
	Failure   *string `json:"failure"`
	StoreID   *string `json:"storeId"`
	Livemode  bool    `json:"livemode"`
	CreatedAt string  `json:"createdAt"`
	SettledAt *string `json:"settledAt"`
	// PaymentResponse is the PAYMENT-RESPONSE header for the agent, in settle's answer only.
	PaymentResponse string `json:"paymentResponse,omitempty"`
}

func toJSON(p x402.Payment) paymentJSON {
	out := paymentJSON{PaymentID: p.ID, Status: p.Status, Network: x402.Network(p.ChainID), ChainID: p.ChainID,
		Token: p.Token, Symbol: p.Symbol, Decimals: p.Decimals, Amount: p.Amount.String(), Payer: p.Payer,
		PayTo: p.PayTo, TxHash: httpio.OrNull(p.TxHash), Failure: httpio.OrNull(p.Failure),
		StoreID: httpio.OrNull(p.Store), Livemode: p.Live, CreatedAt: p.CreatedAt.UTC().Format(time.RFC3339)}
	out.Resource.URL, out.Resource.Description = p.Resource.URL, p.Resource.Description
	if p.SettledAt != nil {
		out.SettledAt = httpio.OrNullTime(*p.SettledAt)
	}
	return out
}

// header is the base64 of the JSON, as x402's headers carry it.
func header(v any) string {
	b, _ := json.Marshal(v)
	return base64.StdEncoding.EncodeToString(b)
}
