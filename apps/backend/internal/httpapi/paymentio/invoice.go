package paymentio

import (
	"encoding/json"
	"math/big"
	"strconv"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/intents"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
	"github.com/forwend/forwend/apps/backend/internal/ledger"
)

// PublicInvoice is an invoice as its pay page reads it, from GET /v1/invoices/{payToken} and a payment link's Pay.
// It leaves out the client's contact details: the pay link is the only key.
type PublicInvoice struct {
	DepositSummary *depositSummary      `json:"depositSummary,omitempty"`
	Amounts        *InvoiceAmounts      `json:"amounts,omitempty"`
	DocumentKind   invoice.DocumentKind `json:"documentKind"`
	InvoiceID      string               `json:"invoiceId"`
	OptionID       string               `json:"optionId"`
	OptionLocked   bool                 `json:"optionLocked"`
	PickedOptionID *string              `json:"pickedOptionId"`
	OptionCount    int                  `json:"optionCount"`
	Confirming     bool                 `json:"confirming"`
	Closed         bool                 `json:"closed"`
	Number         *int64               `json:"number"` // null for a link invoice before its first deposit
	Title          *string              `json:"title"`
	Note           *string              `json:"note"`
	DueDate        *string              `json:"dueDate"`
	Reference      *string              `json:"reference"`
	AgreedValue    *Agreed              `json:"agreedValue"`
	Brand          *brand               `json:"brand"`
	Issuer         *issuerName          `json:"issuer"`
	SenderName     *string              `json:"senderName"`
	ReturnURL      *string              `json:"returnUrl"`
	ChainID        uint64               `json:"chainId"`
	Livemode       bool                 `json:"livemode"`
	Token          string               `json:"token"`
	Amount         string               `json:"amount"`
	OptionFees
	Recipient        string            `json:"recipient"`
	Factory          string            `json:"factory"`
	ReceiveAddress   string            `json:"receiveAddress"`
	ExpiresAt        string            `json:"expiresAt"`
	ClosesAt         string            `json:"closesAt"` // expiresAt, or the reopened close
	SettleDeadline   string            `json:"settleDeadline"`
	PaymentStatus    string            `json:"paymentStatus"`
	SettlementStatus string            `json:"settlementStatus"`
	CreatedAt        string            `json:"createdAt"`
	PaidAt           *string           `json:"paidAt"`
	Deposits         []publicDeposit   `json:"deposits"`
	Options          []publicOption    `json:"options"`
	Lines            []InvoiceLine     `json:"lines"`       // base units of the invoice's option
	NextCheckAt      *string           `json:"nextCheckAt"` // null: Check status may run now
	Updates          []update          `json:"updates"`     // newest first
	ReplacedBy       *publicRevision   `json:"replacedBy"`
	CrossChain       *publicCrossChain `json:"crossChain"`
	CrossChainOn     bool              `json:"crossChainOn"`
}

type depositSummary struct {
	Count         int64  `json:"count"`
	OnTimeAmount  string `json:"onTimeAmount"`
	LateAmount    string `json:"lateAmount"`
	PendingAmount string `json:"pendingAmount"`
}

type brand struct {
	StoreID string  `json:"storeId"`
	Color   *string `json:"color"`
	LogoAt  *string `json:"logoAt"`
}

type issuerName struct {
	Name string `json:"name"`
}

type publicDeposit struct {
	TxHash      string `json:"txHash"`
	LogIndex    uint64 `json:"logIndex"`
	BlockNumber uint64 `json:"blockNumber"`
	BlockTime   string `json:"blockTime"`
	InvoiceDeposit
}

type publicOption struct {
	DepositSummary *depositSummary `json:"depositSummary,omitempty"`
	ClosesAt       string          `json:"closesAt"`
	Amounts        *InvoiceAmounts `json:"amounts,omitempty"`
	OptionID       string          `json:"optionId"`
	ChainID        uint64          `json:"chainId"`
	Token          string          `json:"token"`
	Symbol         string          `json:"symbol"`
	Decimals       int             `json:"decimals"`
	Amount         string          `json:"amount"`
	OptionFees
	ReceiveAddress string          `json:"receiveAddress"`
	Deposits       []publicDeposit `json:"deposits"`
}

// From and To are a due date's old and new value, null for other fields.
type update struct {
	At    string  `json:"at"`
	Field string  `json:"field"`
	From  *string `json:"from"`
	To    *string `json:"to"`
}

type publicRevision struct {
	Number   int64   `json:"number"`
	PayToken *string `json:"payToken"`
}

// DestinationTx keeps https explorerUrl when present, omitting empty ones on slim views.
type DestinationTx struct {
	Hash        string `json:"hash"`
	ExplorerURL string `json:"explorerUrl,omitempty"`
}

func DestinationTxs(in []intents.Tx) []DestinationTx {
	out := make([]DestinationTx, 0, len(in))
	for _, t := range in {
		out = append(out, DestinationTx{Hash: t.Hash, ExplorerURL: t.ExplorerURL})
	}
	return out
}

// publicCrossChain is a payment through NEAR Intents; Signed is 1Click's answer the pay page checks.
type publicCrossChain struct {
	QuoteID        string          `json:"quoteId"`
	AssetID        string          `json:"assetId"`
	Blockchain     string          `json:"blockchain"`
	Symbol         string          `json:"symbol"`
	CoingeckoID    *string         `json:"coingeckoId"`
	Decimals       int             `json:"decimals"`
	RefundTo       string          `json:"refundTo"`
	AmountIn       string          `json:"amountIn"`
	Status         string          `json:"status"`
	Deposited      *string         `json:"deposited"`
	Delivered      *string         `json:"delivered"`
	Refunded       *string         `json:"refunded"`
	OriginTxs      []intents.Tx    `json:"originTxs"`
	DestinationTxs []DestinationTx `json:"destinationTxs"`
	ShownUntil     string          `json:"shownUntil"`
	Deadline       string          `json:"deadline"`
	DepositSeenAt  *string         `json:"depositSeenAt"`
	ConvertedAt    *string         `json:"convertedAt"`
	Signed         json.RawMessage `json:"signed"`
}

// InvoiceAmounts is the part of Amounts the invoice pages read.
type InvoiceAmounts struct {
	ReconciliationStatus ledger.ReconciliationStatus `json:"reconciliationStatus"`
	Payable              string                      `json:"payable"`
	Held                 string                      `json:"held"`
	ObservedRefunded     string                      `json:"observedRefunded"`
	LastReturnTxHash     *string                     `json:"lastReturnTxHash"`
	Unreconciled         bool                        `json:"unreconciled"`
	HasPolicyException   bool                        `json:"hasPolicyException"`
}

func FromInvoiceAmounts(a *ledger.Amounts) *InvoiceAmounts {
	if a == nil {
		return nil
	}
	return &InvoiceAmounts{ReconciliationStatus: a.ReconciliationStatus, Payable: a.Payable.String(),
		Held: a.Held.String(), ObservedRefunded: a.ObservedRefunded.String(),
		LastReturnTxHash: httpio.OrNull(a.LastReturnTxHash), Unreconciled: a.Unreconciled,
		HasPolicyException: a.HasPolicyException}
}

// OptionFees is Fees without the net amount, which the invoice pages work out themselves.
type OptionFees struct {
	NetworkFee  string `json:"networkFee"`
	PlatformFee string `json:"platformFee"`
	FeesPaidBy  string `json:"feesPaidBy"`
}

func FromOptionFees(f invoice.Fees) OptionFees {
	return OptionFees{NetworkFee: f.Network.String(), PlatformFee: f.Platform.String(), FeesPaidBy: f.PaidBy}
}

// Agreed is a price agreed in fiat; Amount is in the currency's minor units.
type Agreed struct {
	Currency string `json:"currency"`
	Amount   string `json:"amount"`
	Decimals int    `json:"decimals"`
	Date     string `json:"date"`
}

func FromAgreed(a *invoice.AgreedValue) *Agreed {
	if a == nil {
		return nil
	}
	return &Agreed{Currency: a.Currency, Amount: strconv.FormatInt(a.Amount, 10), Decimals: a.Decimals, Date: a.Date}
}

type InvoiceLine struct {
	Description string `json:"description"`
	Quantity    string `json:"quantity"`
	UnitPrice   string `json:"unitPrice"`
	Amount      string `json:"amount"`
}

func InvoiceLines(lines []invoice.Line) []InvoiceLine {
	out := []InvoiceLine{}
	for _, l := range lines {
		out = append(out, InvoiceLine{Description: l.Description, Quantity: l.Quantity, UnitPrice: l.UnitPrice.String(),
			Amount: l.Amount.String()})
	}
	return out
}

// InvoiceDeposit is a transfer's amount and progress, as both invoice pages read it.
type InvoiceDeposit struct {
	Amount      string  `json:"amount"`
	Status      string  `json:"status"`
	Late        bool    `json:"late"`
	Paid        *string `json:"paid"` // booked to the creator; null until booked
	BlocksLeft  uint64  `json:"blocksLeft"`
	BlocksTotal uint64  `json:"blocksTotal"`
	SecondsLeft int64   `json:"secondsLeft"`
}

func InvoiceDeposits(deposits []invoice.Deposit) []InvoiceDeposit {
	out := []InvoiceDeposit{}
	for _, d := range deposits {
		out = append(out, toInvoiceDeposit(d))
	}
	return out
}

func toInvoiceDeposit(d invoice.Deposit) InvoiceDeposit {
	out := InvoiceDeposit{Amount: d.Amount.String(), Status: d.Status, Late: d.Late, BlocksLeft: d.BlocksLeft,
		BlocksTotal: d.BlocksTotal, SecondsLeft: int64(d.TimeLeft / time.Second)}
	if d.Paid != nil {
		out.Paid = httpio.OrNull(d.Paid.String())
	}
	return out
}

// Units is a base-unit amount as text; nil while unknown.
func Units(n *big.Int) *string {
	if n == nil {
		return nil
	}
	s := n.String()
	return &s
}

func PublicInvoiceOf(inv invoice.Invoice) PublicInvoice {
	out := PublicInvoice{DepositSummary: toDepositSummary(inv.DepositSummary), Amounts: FromInvoiceAmounts(inv.Amounts),
		DocumentKind: inv.DocumentKind, InvoiceID: inv.ID, OptionID: inv.OptionID, OptionLocked: inv.OptionLocked,
		PickedOptionID: httpio.OrNull(inv.PickedOptionID), OptionCount: inv.OptionCount, Confirming: inv.Confirming,
		Closed: inv.Closed, Number: inv.Number, Title: httpio.OrNull(inv.Title), Note: httpio.OrNull(inv.Note),
		DueDate: httpio.OrNull(inv.DueDate), Reference: httpio.OrNull(inv.Reference), AgreedValue: FromAgreed(inv.Agreed),
		SenderName: httpio.OrNull(inv.SenderName), ReturnURL: httpio.OrNull(inv.ReturnURL), ChainID: inv.ChainID,
		Livemode: inv.Livemode, Token: inv.Token, Amount: inv.Amount.String(), OptionFees: FromOptionFees(inv.Fees),
		Recipient: inv.Recipient, Factory: inv.Factory, ReceiveAddress: inv.ReceiveAddress,
		ExpiresAt: inv.ExpiresAt.Format(time.RFC3339), ClosesAt: inv.ClosesAt.Format(time.RFC3339),
		SettleDeadline: inv.SettleDeadline.Format(time.RFC3339), PaymentStatus: inv.PaymentStatus,
		SettlementStatus: inv.SettlementStatus, CreatedAt: inv.CreatedAt.UTC().Format(time.RFC3339),
		PaidAt: httpio.OrNullTime(inv.PaidAt), Deposits: publicDeposits(inv.Deposits), Options: []publicOption{},
		Lines: InvoiceLines(inv.Lines), NextCheckAt: httpio.OrNullTime(inv.NextCheckAt), Updates: []update{},
		CrossChain: toPublicCrossChain(inv.CrossChain), CrossChainOn: inv.CrossChainOn}
	if i := inv.Issuer; i != nil {
		out.Issuer = &issuerName{Name: i.Name}
	}
	if inv.StoreID != "" {
		out.Brand = &brand{StoreID: inv.StoreID, Color: httpio.OrNull(inv.BrandColor)}
		if inv.LogoAt != nil {
			out.Brand.LogoAt = httpio.OrNullTime(*inv.LogoAt)
		}
	}
	if r := inv.ReplacedBy; r != nil {
		out.ReplacedBy = &publicRevision{Number: r.Number, PayToken: httpio.OrNull(r.PayToken)}
	}
	for _, u := range inv.Updates {
		out.Updates = append(out.Updates, update{At: u.At.UTC().Format(time.RFC3339), Field: u.Field,
			From: httpio.OrNull(u.From), To: httpio.OrNull(u.To)})
	}
	for _, o := range inv.Options {
		out.Options = append(out.Options, publicOption{DepositSummary: toDepositSummary(o.DepositSummary),
			ClosesAt: o.ClosesAt.Format(time.RFC3339), Amounts: FromInvoiceAmounts(o.Amounts), OptionID: o.ID,
			ChainID: o.ChainID, Token: o.Token, Symbol: o.Symbol, Decimals: o.Decimals, Amount: o.Amount.String(),
			OptionFees: FromOptionFees(o.Fees), ReceiveAddress: o.ReceiveAddress, Deposits: publicDeposits(o.Deposits)})
	}
	return out
}

func toDepositSummary(summary *invoice.DepositSummary) *depositSummary {
	if summary == nil {
		return nil
	}
	return &depositSummary{Count: summary.Count, OnTimeAmount: summary.OnTimeAmount.String(),
		LateAmount: summary.LateAmount.String(), PendingAmount: summary.PendingAmount.String()}
}

func publicDeposits(deposits []invoice.Deposit) []publicDeposit {
	out := []publicDeposit{}
	for _, d := range deposits {
		out = append(out, publicDeposit{TxHash: d.TxHash, LogIndex: d.LogIndex, BlockNumber: d.BlockNumber,
			BlockTime: d.BlockTime.Format(time.RFC3339), InvoiceDeposit: toInvoiceDeposit(d)})
	}
	return out
}

func toPublicCrossChain(c *invoice.CrossChainPayment) *publicCrossChain {
	if c == nil {
		return nil
	}
	return &publicCrossChain{QuoteID: c.QuoteID, AssetID: c.Asset, Blockchain: c.Blockchain, Symbol: c.Symbol,
		CoingeckoID: httpio.OrNull(c.CoingeckoID), Decimals: c.Decimals, RefundTo: c.RefundTo, AmountIn: c.AmountIn.String(), Status: c.Status,
		Deposited: httpio.OrNullBig(c.Deposited), Delivered: httpio.OrNullBig(c.Delivered), Refunded: httpio.OrNullBig(c.Refunded),
		OriginTxs: c.OriginTxs, DestinationTxs: DestinationTxs(c.DestinationTxs),
		ShownUntil: c.ShownUntil.Format(time.RFC3339), Deadline: c.Deadline.Format(time.RFC3339),
		DepositSeenAt: httpio.OrNullTimePtr(c.DepositSeenAt, time.RFC3339),
		ConvertedAt:   httpio.OrNullTimePtr(c.ConvertedAt, time.RFC3339), Signed: c.Signed}
}
