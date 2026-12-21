package paymentapi

import (
	"math/big"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/auth"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/paymentio"
	"github.com/forwend/forwend/apps/backend/internal/intents"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
)

// rowJSON is a payment in the list and the attention list, which the web polls: only what a row shows.
type rowJSON struct {
	paymentio.Summary
	paymentJSON
	CustomerName  *string          `json:"customerName"`
	CustomerEmail *string          `json:"customerEmail"`
	Amounts       *rowAmountsJSON  `json:"amounts,omitempty"`
	Receipts      []rowReceiptJSON `json:"receipts"`
	CrossChain    bool             `json:"crossChain"` // a NEAR Intents deposit pays it
}

// rowAmountsJSON adds up to what a row shows as received when it has no receipts.
type rowAmountsJSON struct {
	Payable  string `json:"payable"`
	Held     string `json:"held"`
	Settled  string `json:"settled"`
	Fees     string `json:"fees"`
	Refunded string `json:"refunded"`
}

type rowReceiptJSON struct {
	OptionID string `json:"optionId"`
	ChainID  uint64 `json:"chainId"`
	Symbol   string `json:"symbol"`
	Decimals int    `json:"decimals"`
	Received string `json:"received"`
	Pending  string `json:"pending"`
}

// paymentJSON is what a row and the detail page show beyond the summary.
type paymentJSON struct {
	Source           invoice.PaymentSource `json:"source"`
	CreatedAt        string                `json:"createdAt"`
	Decimals         int                   `json:"decimals"`
	Amount           string                `json:"amount"`
	OptionID         string                `json:"optionId"`
	SettlementStatus string                `json:"settlementStatus"`
	Wallet           string                `json:"wallet"`
}

func toPayment(inv invoice.Invoice) paymentJSON {
	return paymentJSON{Source: inv.PaymentSource(), CreatedAt: inv.CreatedAt.UTC().Format(time.RFC3339Nano), Decimals: inv.Decimals,
		Amount: inv.Amount.String(), OptionID: inv.OptionID, SettlementStatus: inv.SettlementStatus, Wallet: inv.Wallet}
}

func toRow(inv invoice.Invoice) rowJSON {
	row := rowJSON{Summary: paymentio.SummaryOf(inv), paymentJSON: toPayment(inv), CustomerName: httpio.OrNull(inv.ClientName),
		CustomerEmail: httpio.OrNull(inv.ClientEmail), Receipts: []rowReceiptJSON{}, CrossChain: inv.CrossChain != nil}
	if a := inv.Amounts; a != nil {
		row.Amounts = &rowAmountsJSON{Payable: a.Payable.String(), Held: a.Held.String(), Settled: a.Settled.String(),
			Fees: a.Fees.String(), Refunded: a.Refunded.String()}
	}
	for _, r := range inv.Receipts {
		row.Receipts = append(row.Receipts, rowReceiptJSON{OptionID: r.OptionID, ChainID: r.ChainID, Symbol: r.Symbol,
			Decimals: r.Decimals, Received: r.Received.String(), Pending: r.Pending.String()})
	}
	return row
}

type detailsJSON struct {
	paymentio.Checkout
	paymentJSON
	DocumentKind invoice.DocumentKind `json:"documentKind"`
	StoreID      *string              `json:"storeId"`
	LinkID       *string              `json:"linkId"`
	Receipts     []receiptJSON        `json:"receipts"`
	CrossChain   *crossChainJSON      `json:"crossChain"`
	Customer     customerJSON         `json:"customer"`
	Metadata     map[string]string    `json:"metadata"`
	Items        []itemJSON           `json:"items"`
	Options      []optionJSON         `json:"options"`
	Problems     []detailProblemJSON  `json:"problems"`
}

type receiptJSON struct {
	OptionID string `json:"optionId"`
	Received string `json:"received"`
	Pending  string `json:"pending"`
	Held     string `json:"held"`
}

// crossChainJSON is what the page shows of a NEAR Intents payment.
type crossChainJSON struct {
	Blockchain     string                    `json:"blockchain"`
	Symbol         string                    `json:"symbol"`
	CoingeckoID    *string                   `json:"coingeckoId"`
	Decimals       int                       `json:"decimals"`
	AmountIn       string                    `json:"amountIn"`
	Status         string                    `json:"status"`
	Deposited      *string                   `json:"deposited"`
	Refunded       *string                   `json:"refunded"`
	OriginTxs      []intents.Tx              `json:"originTxs"`
	DestinationTxs []paymentio.DestinationTx `json:"destinationTxs"`
	DepositSeenAt  *string                   `json:"depositSeenAt"`
	ConvertedAt    *string                   `json:"convertedAt"`
}

func toCrossChain(c *invoice.CrossChainPayment) *crossChainJSON {
	if c == nil {
		return nil
	}
	return &crossChainJSON{Blockchain: c.Blockchain, Symbol: c.Symbol, CoingeckoID: httpio.OrNull(c.CoingeckoID),
		Decimals: c.Decimals, AmountIn: c.AmountIn.String(), Status: c.Status,
		Deposited: httpio.OrNullBig(c.Deposited), Refunded: httpio.OrNullBig(c.Refunded), OriginTxs: c.OriginTxs,
		DestinationTxs: paymentio.DestinationTxs(c.DestinationTxs), DepositSeenAt: httpio.OrNullTimePtr(c.DepositSeenAt, time.RFC3339),
		ConvertedAt: httpio.OrNullTimePtr(c.ConvertedAt, time.RFC3339)}
}

type attentionItemJSON struct {
	rowJSON
	Problems []problemJSON `json:"problems"`
}

type webhookProblemJSON struct {
	EndpointID      string `json:"endpointId"`
	Description     string `json:"description"`
	Failed          int64  `json:"failed"`
	DisabledPending int64  `json:"disabledPending"`
}

type customerJSON struct {
	Name  *string `json:"name"`
	Email *string `json:"email"`
}

type itemJSON struct {
	Description string `json:"description"`
	Quantity    string `json:"quantity"`
	UnitPrice   string `json:"unitPrice"`
	Amount      string `json:"amount"`
}

type optionJSON struct {
	OptionID         string             `json:"optionId"`
	ChainID          uint64             `json:"chainId"`
	Token            string             `json:"token"`
	Symbol           string             `json:"symbol"`
	Decimals         int                `json:"decimals"`
	Amount           string             `json:"amount"`
	NetworkFee       string             `json:"networkFee"`
	PlatformFee      string             `json:"platformFee"`
	FeesPaidBy       string             `json:"feesPaidBy"`
	SettlementStatus string             `json:"settlementStatus"`
	Amounts          *optionAmountsJSON `json:"amounts"`
	Settlement       *settlementJSON    `json:"settlement"`
	Returns          []returnJSON       `json:"returns"`
	Deposits         []depositJSON      `json:"deposits"`
}

type optionAmountsJSON struct {
	Payable  string `json:"payable"`
	Settled  string `json:"settled"`
	Refunded string `json:"refunded"`
}

type returnJSON struct {
	TxHash    string `json:"txHash"`
	To        string `json:"to"`
	Amount    string `json:"amount"`
	BlockTime string `json:"blockTime"`
}

type depositJSON struct {
	TxHash      string  `json:"txHash"`
	LogIndex    uint64  `json:"logIndex"`
	Amount      string  `json:"amount"`
	BlockTime   string  `json:"blockTime"`
	Status      string  `json:"status"`
	Late        bool    `json:"late"`
	Paid        *string `json:"paid"` // booked to the creator; null until booked
	BlocksLeft  uint64  `json:"blocksLeft"`
	BlocksTotal uint64  `json:"blocksTotal"`
	SecondsLeft int64   `json:"secondsLeft"`
}

type settlementJSON struct {
	Status        string  `json:"status"`
	Wait          *string `json:"wait"`
	SignedAt      *string `json:"signedAt"`
	TxHash        *string `json:"txHash"`
	ReceiptTxHash *string `json:"receiptTxHash"`
	BlocksLeft    *uint64 `json:"blocksLeft"`
	SecondsLeft   *int64  `json:"secondsLeft"`
}

type problemAssetJSON struct {
	Symbol   string `json:"symbol"`
	Decimals int    `json:"decimals"`
}

// problemJSON is what the attention list shows of a problem.
type problemJSON struct {
	Code   invoice.PaymentProblemCode `json:"code"`
	Reason *string                    `json:"reason"`
	Amount *string                    `json:"amount"`
	Asset  *problemAssetJSON          `json:"asset"`
}

type detailProblemJSON struct {
	problemJSON
	Action     invoice.PaymentAction `json:"action"`
	OptionID   *string               `json:"optionId"`
	EndpointID *string               `json:"endpointId"`
	EventID    *string               `json:"eventId"`
}

func toProblem(problem invoice.PaymentProblem) problemJSON {
	row := problemJSON{Code: problem.Code, Reason: httpio.OrNull(problem.Reason), Amount: optionalAmount(problem.Amount)}
	if asset := problem.Asset; asset != nil {
		row.Asset = &problemAssetJSON{Symbol: asset.Symbol, Decimals: asset.Decimals}
	}
	return row
}

func toDetails(detail invoice.PaymentDetails, webURL string, access auth.Access) detailsJSON {
	inv := detail.Invoice
	out := detailsJSON{Checkout: paymentio.CheckoutOf(inv, webURL), paymentJSON: toPayment(inv), DocumentKind: inv.DocumentKind,
		StoreID: httpio.OrNull(inv.StoreID), LinkID: httpio.OrNull(inv.LinkID), Receipts: []receiptJSON{}, CrossChain: toCrossChain(inv.CrossChain),
		Customer: customerJSON{Name: httpio.OrNull(inv.ClientName), Email: httpio.OrNull(inv.ClientEmail)}, Metadata: inv.Metadata,
		Items: []itemJSON{}, Options: []optionJSON{}, Problems: []detailProblemJSON{}}
	for _, r := range inv.Receipts {
		out.Receipts = append(out.Receipts, receiptJSON{OptionID: r.OptionID, Received: r.Received.String(), Pending: r.Pending.String(), Held: r.Held.String()})
	}
	for _, line := range inv.Lines {
		out.Items = append(out.Items, itemJSON{Description: line.Description, Quantity: line.Quantity, UnitPrice: line.UnitPrice.String(), Amount: line.Amount.String()})
	}
	for _, option := range detail.Options {
		row := optionJSON{OptionID: option.ID, ChainID: option.ChainID, Token: option.Token, Symbol: option.Symbol, Decimals: option.Decimals,
			Amount: option.Amount.String(), NetworkFee: option.Fees.Network.String(), PlatformFee: option.Fees.Platform.String(), FeesPaidBy: option.Fees.PaidBy,
			SettlementStatus: option.State.SettlementStatus, Returns: []returnJSON{}, Deposits: []depositJSON{}}
		if a := option.Amounts; a != nil {
			row.Amounts = &optionAmountsJSON{Payable: a.Payable.String(), Settled: a.Settled.String(), Refunded: a.Refunded.String()}
		}
		for _, r := range option.Returns {
			row.Returns = append(row.Returns, returnJSON{TxHash: r.TxHash, To: r.To, Amount: r.Amount.String(),
				BlockTime: r.BlockTime.Format(time.RFC3339)})
		}
		for _, d := range option.Deposits {
			row.Deposits = append(row.Deposits, depositJSON{TxHash: d.TxHash, LogIndex: d.LogIndex, Amount: d.Amount.String(),
				BlockTime: d.BlockTime.Format(time.RFC3339), Status: d.Status, Late: d.Late, Paid: optionalAmount(d.Paid),
				BlocksLeft: d.BlocksLeft, BlocksTotal: d.BlocksTotal, SecondsLeft: int64(d.TimeLeft / time.Second)})
		}
		if settlement := option.Settlement; settlement != nil {
			row.Settlement = &settlementJSON{Status: settlement.Status, Wait: httpio.OrNull(settlement.Wait),
				SignedAt: optionalTime(settlement.SignedAt), TxHash: httpio.OrNull(settlement.TxHash), ReceiptTxHash: settlement.ReceiptTxHash}
			if settlement.Progress != nil {
				seconds := int64(settlement.Progress.TimeLeft / time.Second)
				row.Settlement.BlocksLeft = &settlement.Progress.BlocksLeft
				row.Settlement.SecondsLeft = &seconds
			}
		}
		out.Options = append(out.Options, row)
	}
	for _, problem := range detail.Problems {
		action := problem.Action
		if action == invoice.ActionReviewWebhooks && !access.Can(auth.Webhooks) {
			action = invoice.ActionAskAdmin
		}
		out.Problems = append(out.Problems, detailProblemJSON{problemJSON: toProblem(problem), Action: action, OptionID: httpio.OrNull(problem.OptionID),
			EndpointID: httpio.OrNull(problem.EndpointID), EventID: httpio.OrNull(problem.EventID)})
	}
	return out
}

func optionalAmount(amount *big.Int) *string {
	if amount == nil {
		return nil
	}
	value := amount.String()
	return &value
}

func optionalTime(at *time.Time) *string {
	if at == nil {
		return nil
	}
	value := at.UTC().Format(time.RFC3339Nano)
	return &value
}
