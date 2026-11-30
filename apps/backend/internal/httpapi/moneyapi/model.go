package moneyapi

import (
	"math/big"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/activity"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
)

type tokenJSON struct {
	ChainID  uint64 `json:"chainId"`
	Token    string `json:"token"`
	Symbol   string `json:"symbol"`
	Decimals int    `json:"decimals"`
}

func toTokenJSON(a chain.Asset) tokenJSON {
	return tokenJSON{ChainID: a.ChainID, Token: a.Token, Symbol: a.Symbol, Decimals: a.Decimals}
}

// assetJSON is what a money row shows of its token: the amount's network, symbol and decimals.
type assetJSON struct {
	ChainID  uint64 `json:"chainId"`
	Symbol   string `json:"symbol"`
	Decimals int    `json:"decimals"`
}

func toAssetJSON(a chain.Asset) assetJSON {
	return assetJSON{ChainID: a.ChainID, Symbol: a.Symbol, Decimals: a.Decimals}
}

type balancesJSON struct {
	Tokens []tokenBalanceJSON `json:"tokens"`
}

type tokenBalanceJSON struct {
	tokenJSON
	Sendable   bool    `json:"sendable"`
	Wallet     *string `json:"wallet"`
	Pending    string  `json:"pending"`
	Settling   string  `json:"settling"`
	Confirming string  `json:"confirming"`
	Partial    string  `json:"partial"`
	Held       string  `json:"held"`
}

type activityJSON struct {
	Items      []activityItemJSON `json:"items"`
	NextCursor *string            `json:"nextCursor"`
}

type activityItemJSON struct {
	PaymentStatus string `json:"paymentStatus"`
	Confirming    bool   `json:"confirming"`
	Kind          string `json:"kind"`
	At            string `json:"at"`
	InvoiceID     string `json:"invoiceId"`
	assetJSON
	Amount         string  `json:"amount"`
	Status         string  `json:"status"`
	TxHash         string  `json:"txHash,omitempty"`
	OptionCount    int     `json:"optionCount"`
	Closed         bool    `json:"closed"`
	Held           bool    `json:"held"`
	MerchantAmount *string `json:"merchantAmount"`
	HeldAmount     *string `json:"heldAmount"`
	Number         *int64  `json:"number"`
	Reference      *string `json:"reference"`
	ClientName     *string `json:"clientName"`
	Title          *string `json:"title"`
}

func optionalAmount(amount *big.Int) *string {
	if amount == nil {
		return nil
	}
	value := amount.String()
	return &value
}

type transactionsJSON struct {
	Items      []transactionJSON `json:"items"`
	NextCursor *string           `json:"nextCursor"`
}

type transactionJSON struct {
	assetJSON
	Direction      string                  `json:"direction"`
	Amount         string                  `json:"amount"`
	Counterparty   string                  `json:"counterparty"`
	TxHash         string                  `json:"txHash"`
	LogIndex       uint64                  `json:"logIndex"`
	At             string                  `json:"at"`
	Status         string                  `json:"status"`
	Classification string                  `json:"classification"`
	Labelable      bool                    `json:"labelable"`
	Payment        *transactionPaymentJSON `json:"payment,omitempty"`
	Invoice        *transactionInvoiceJSON `json:"invoice"`
	RecordsValue   *recordsValueJSON       `json:"recordsValue"`
	FeePaid        *string                 `json:"feePaid"` // token base units; null when not a known send
}

type recordsValueJSON struct {
	Currency string `json:"currency"`
	Amount   string `json:"amount"`
	RateDate string `json:"rateDate"`
}

type transactionPaymentJSON struct {
	PaymentID       string  `json:"paymentId"`
	PolicyException *string `json:"policyException"`
	Unreconciled    bool    `json:"unreconciled"`
	Fees            *string `json:"fees"` // paid out before the rest reached the wallet
}

type transactionInvoiceJSON struct {
	InvoiceID  string  `json:"invoiceId"`
	Number     int64   `json:"number"`
	ClientName *string `json:"clientName"`
}

func toTransactionJSON(t activity.Transfer) transactionJSON {
	out := transactionJSON{assetJSON: toAssetJSON(t.Asset), Direction: t.Direction, Amount: t.Amount.String(),
		Counterparty: t.Counterparty, TxHash: t.TxHash, LogIndex: t.LogIndex, At: t.At.Format(time.RFC3339), Status: t.Status,
		Classification: t.Classification(), Labelable: t.Labelable()}
	if p := t.Payment; p != nil {
		out.Payment = &transactionPaymentJSON{PaymentID: p.ID, PolicyException: httpio.OrNull(p.PolicyException),
			Unreconciled: p.Unreconciled}
		if p.Fees != nil {
			fees := p.Fees.String()
			out.Payment.Fees = &fees
		}
	}
	if i := t.Invoice; i != nil {
		out.Invoice = &transactionInvoiceJSON{InvoiceID: i.ID, Number: i.Number, ClientName: httpio.OrNull(i.ClientName)}
	}
	if amount, day, ok := t.RecordsValue(); ok {
		out.RecordsValue = &recordsValueJSON{Currency: t.RecordsCurrency, Amount: amount, RateDate: day.Format(time.DateOnly)}
	}
	if t.FeePaid != nil {
		paid := t.FeePaid.String()
		out.FeePaid = &paid
	}
	return out
}

type balanceHistoryJSON struct {
	Points          []historyPointJSON `json:"points"`
	Tokens          []tokenHistoryJSON `json:"tokens"`
	TransfersIn     int                `json:"transfersIn"`
	TransfersInMore bool               `json:"transfersInMore"`
}

type historyPointJSON struct {
	At string `json:"at"`
}

type tokenHistoryJSON struct {
	ChainID  uint64   `json:"chainId"`
	Token    string   `json:"token"`
	Decimals int      `json:"decimals"`
	Balances []string `json:"balances"`
	Received []string `json:"received"`
	Sent     []string `json:"sent"`
}

func baseUnits(amounts []*big.Int) []string {
	if amounts == nil {
		return nil
	}
	out := make([]string, len(amounts))
	for i, a := range amounts {
		out[i] = a.String()
	}
	return out
}
