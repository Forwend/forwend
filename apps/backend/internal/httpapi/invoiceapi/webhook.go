package invoiceapi

import (
	"encoding/json"
	"math/big"
	"strconv"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/intents"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
	"github.com/forwend/forwend/apps/backend/internal/ledger"
	"github.com/forwend/forwend/apps/backend/internal/webhook"
)

// The webhook body is a contract with merchants' servers, so its types stay apart from the API answers:
// slimming an answer must never change what a delivery carries.

type webhookEventJSON struct {
	ID        string          `json:"id"`
	Type      string          `json:"type"`
	Livemode  bool            `json:"livemode"`
	Sequence  int64           `json:"sequence"`
	Timestamp string          `json:"timestamp"`
	Data      webhookDataJSON `json:"data"`
}

type webhookDataJSON struct {
	Invoice hookInvoiceJSON `json:"invoice"`
	Held    *heldJSON       `json:"held"` // null except on invoice.held
}

type heldJSON struct {
	Amount   string  `json:"amount"`
	Reason   string  `json:"reason"`
	OptionID *string `json:"optionId"`
}

func toWebhookEventJSON(e webhook.Event, inv invoice.Invoice) webhookEventJSON {
	out := webhookEventJSON{ID: e.ID, Type: e.Type, Livemode: e.Livemode, Sequence: e.Sequence,
		Timestamp: e.CreatedAt.UTC().Format(time.RFC3339), Data: webhookDataJSON{Invoice: toHookInvoiceJSON(inv)}}
	if h := e.Held; h != nil {
		out.Data.Held = &heldJSON{Amount: h.Amount, Reason: h.Reason, OptionID: httpio.OrNull(h.OptionID)}
	}
	return out
}

// EventBody is a webhook event with its invoice as the owner reads it at send time.
func EventBody(e webhook.Event, inv invoice.Invoice) ([]byte, error) {
	return json.Marshal(toWebhookEventJSON(e, inv))
}

type hookBaseJSON struct {
	Amounts        *hookAmountsJSON     `json:"amounts,omitempty"`
	Purpose        invoice.Purpose      `json:"purpose"`
	DocumentKind   invoice.DocumentKind `json:"documentKind"`
	LinkID         *string              `json:"linkId,omitempty"`
	InvoiceID      string               `json:"invoiceId"`
	PayToken       *string              `json:"payToken"`
	OptionID       string               `json:"optionId"`
	OptionLocked   bool                 `json:"optionLocked"`
	PickedOptionID *string              `json:"pickedOptionId"`
	OptionCount    int                  `json:"optionCount"`
	Confirming     bool                 `json:"confirming"`
	Closed         bool                 `json:"closed"`
	Number         *int64               `json:"number"`
	Title          *string              `json:"title"`
	Note           *string              `json:"note"`
	DueDate        *string              `json:"dueDate"`
	SupplyDate     *string              `json:"supplyDate"`
	Reference      *string              `json:"reference"`
	AgreedValue    *hookAgreedJSON      `json:"agreedValue"`
	Client         hookClientJSON       `json:"client"`
	Store          *hookStoreJSON       `json:"store,omitempty"`
	Metadata       map[string]string    `json:"metadata"` // {} when none was sent
	Brand          *hookBrandJSON       `json:"brand"`
	Issuer         *hookIssuerJSON      `json:"issuer"`
	SenderName     *string              `json:"senderName"`
	ReturnURL      *string              `json:"returnUrl"`
	ChainID        uint64               `json:"chainId"`
	Livemode       bool                 `json:"livemode"`
	Token          string               `json:"token"`
	Amount         string               `json:"amount"`
	hookFeesJSON
	Recipient        string  `json:"recipient"`
	Factory          string  `json:"factory"`
	ReceiveAddress   string  `json:"receiveAddress"`
	ExpiresAt        string  `json:"expiresAt"`
	ClosesAt         string  `json:"closesAt"`
	SettleDeadline   string  `json:"settleDeadline"`
	PaymentStatus    string  `json:"paymentStatus"`
	SettlementStatus string  `json:"settlementStatus"`
	RefundStatus     string  `json:"refundStatus"`
	State            string  `json:"state,omitempty"`
	Wallet           string  `json:"wallet,omitempty"`
	SettlementTxHash *string `json:"settlementTxHash"`
	CreatedAt        string  `json:"createdAt"`
}

type hookDetailJSON struct {
	DepositSummary *hookDepositSummaryJSON `json:"depositSummary,omitempty"`
	hookBaseJSON
	PaidAt       *string             `json:"paidAt"`
	SettledAt    *string             `json:"settledAt"`
	CanceledAt   *string             `json:"canceledAt"`
	Deposits     []hookDepositJSON   `json:"deposits"`
	Options      []hookOptionJSON    `json:"options"`
	Lines        []hookLineJSON      `json:"lines"`
	NextCheckAt  *string             `json:"nextCheckAt"`
	Updates      []hookUpdateJSON    `json:"updates"`
	ReplacedBy   *hookRevisionJSON   `json:"replacedBy"`
	CrossChain   *hookCrossChainJSON `json:"crossChain"`
	CrossChainOn bool                `json:"crossChainOn"`
}

type hookInvoiceJSON struct {
	hookDetailJSON
	SettlementWait *hookSettlementWaitJSON `json:"settlementWait"`
	Sends          []hookSendJSON          `json:"sends"`
	Reminders      hookRemindersJSON       `json:"reminders"`
	Retainer       *hookRetainerJSON       `json:"retainer"`
	History        []hookHistoryJSON       `json:"history"`
	Views          hookViewsJSON           `json:"views"`
	Memo           *string                 `json:"memo"`
	Replaces       *hookRevisionJSON       `json:"replaces"`
	ReopenUntil    *string                 `json:"reopenUntil"`
}

type hookAmountsJSON struct {
	ReconciliationStatus ledger.ReconciliationStatus `json:"reconciliationStatus"`
	Receiver             string                      `json:"receiver"`
	Payable              string                      `json:"payable"`
	Held                 string                      `json:"held"`
	Settled              string                      `json:"settled"`
	Fees                 string                      `json:"fees"`
	Refunded             string                      `json:"refunded"`
	ObservedRefunded     string                      `json:"observedRefunded"`
	LastReturnTxHash     *string                     `json:"lastReturnTxHash"`
	Unreconciled         bool                        `json:"unreconciled"`
	HasPolicyException   bool                        `json:"hasPolicyException"`
}

type hookFeesJSON struct {
	NetworkFee  string `json:"networkFee"`
	PlatformFee string `json:"platformFee"`
	NetAmount   string `json:"netAmount"`
	FeesPaidBy  string `json:"feesPaidBy"`
}

type hookAgreedJSON struct {
	Currency string `json:"currency"`
	Amount   string `json:"amount"`
	Decimals int    `json:"decimals"`
	Date     string `json:"date"`
}

type hookClientJSON struct {
	Name    *string `json:"name"`
	Email   *string `json:"email"`
	Address *string `json:"address"`
	Country *string `json:"country"`
	TaxID   *string `json:"taxId"`
}

type hookStoreJSON struct {
	StoreID string `json:"storeId"`
	Name    string `json:"name"`
}

type hookBrandJSON struct {
	StoreID string  `json:"storeId"`
	Color   *string `json:"color"`
	LogoAt  *string `json:"logoAt"`
}

type hookIssuerJSON struct {
	Name    string  `json:"name"`
	Address string  `json:"address"`
	Country string  `json:"country"`
	TaxID   *string `json:"taxId"`
	Email   string  `json:"email"`
}

type hookDepositSummaryJSON struct {
	Count         int64  `json:"count"`
	OnTimeAmount  string `json:"onTimeAmount"`
	LateAmount    string `json:"lateAmount"`
	PendingAmount string `json:"pendingAmount"`
}

type hookDepositJSON struct {
	TxHash      string  `json:"txHash"`
	LogIndex    uint64  `json:"logIndex"`
	From        string  `json:"from"`
	Amount      string  `json:"amount"`
	BlockNumber uint64  `json:"blockNumber"`
	BlockTime   string  `json:"blockTime"`
	Status      string  `json:"status"`
	Late        bool    `json:"late"`
	Paid        *string `json:"paid"`
	BlocksLeft  uint64  `json:"blocksLeft"`
	BlocksTotal uint64  `json:"blocksTotal"`
	SecondsLeft int64   `json:"secondsLeft"`
}

type hookOptionJSON struct {
	DepositSummary *hookDepositSummaryJSON `json:"depositSummary,omitempty"`
	ClosesAt       string                  `json:"closesAt"`
	Amounts        *hookAmountsJSON        `json:"amounts,omitempty"`
	OptionID       string                  `json:"optionId"`
	ChainID        uint64                  `json:"chainId"`
	Network        string                  `json:"network"`
	Token          string                  `json:"token"`
	Symbol         string                  `json:"symbol"`
	Decimals       int                     `json:"decimals"`
	Amount         string                  `json:"amount"`
	hookFeesJSON
	ReceiveAddress string            `json:"receiveAddress"`
	Deposits       []hookDepositJSON `json:"deposits"`
}

type hookLineJSON struct {
	Description string `json:"description"`
	Quantity    string `json:"quantity"`
	UnitPrice   string `json:"unitPrice"`
	Amount      string `json:"amount"`
}

type hookUpdateJSON struct {
	At    string  `json:"at"`
	Field string  `json:"field"`
	From  *string `json:"from"`
	To    *string `json:"to"`
}

type hookRevisionJSON struct {
	InvoiceID string  `json:"invoiceId"`
	Number    int64   `json:"number"`
	PayToken  *string `json:"payToken"`
}

type hookCrossChainJSON struct {
	Provider       string          `json:"provider"`
	QuoteID        string          `json:"quoteId"`
	AssetID        string          `json:"assetId"`
	Blockchain     string          `json:"blockchain"`
	Symbol         string          `json:"symbol"`
	CoingeckoID    *string         `json:"coingeckoId"`
	Decimals       int             `json:"decimals"`
	DepositAddress string          `json:"depositAddress"`
	RefundTo       string          `json:"refundTo"`
	AmountIn       string          `json:"amountIn"`
	MinAmountIn    string          `json:"minAmountIn"`
	AmountOut      string          `json:"amountOut"`
	Status         string          `json:"status"`
	Deposited      *string         `json:"deposited"`
	Delivered      *string         `json:"delivered"`
	Refunded       *string         `json:"refunded"`
	RefundReason   *string         `json:"refundReason"`
	OriginTxs      []intents.Tx    `json:"originTxs"`
	DestinationTxs []intents.Tx    `json:"destinationTxs"`
	ShownUntil     string          `json:"shownUntil"`
	Deadline       string          `json:"deadline"`
	CreatedAt      string          `json:"createdAt"`
	DepositSeenAt  *string         `json:"depositSeenAt"`
	ConvertedAt    *string         `json:"convertedAt"`
	Signed         json.RawMessage `json:"signed"`
}

type hookSettlementWaitJSON struct {
	Kind        string  `json:"kind"`
	Until       *string `json:"until"`
	SecondsLeft *int64  `json:"secondsLeft"`
}

type hookSendJSON struct {
	RequestedAt string  `json:"requestedAt"`
	SentAt      *string `json:"sentAt"`
	FailedAt    *string `json:"failedAt"`
}

type hookRemindersJSON struct {
	On        bool               `json:"on"`
	StoppedAt *string            `json:"stoppedAt"`
	Emails    []hookReminderJSON `json:"emails"`
}

type hookReminderJSON struct {
	Step string `json:"step"`
	hookSendJSON
}

type hookRetainerJSON struct {
	EndDate     *string `json:"endDate"`
	NextDueDate *string `json:"nextDueDate"`
	NextOn      *string `json:"nextOn"`
	StoppedAt   *string `json:"stoppedAt"`
}

type hookHistoryJSON struct {
	ID       int64             `json:"id"`
	Kind     string            `json:"kind"`
	Actor    string            `json:"actor"`
	At       string            `json:"at"`
	OptionID *string           `json:"optionId"`
	Amount   *string           `json:"amount"`
	Asset    *string           `json:"asset"`
	TxHash   *string           `json:"txHash"`
	Step     *string           `json:"step"`
	Field    *string           `json:"field"`
	From     *string           `json:"from"`
	To       *string           `json:"to"`
	Until    *string           `json:"until"`
	Related  *hookRevisionJSON `json:"related"`
}

type hookViewsJSON struct {
	Count   int64   `json:"count"`
	FirstAt *string `json:"firstAt"`
	LastAt  *string `json:"lastAt"`
}

func toHookInvoiceJSON(inv invoice.Invoice) hookInvoiceJSON {
	out := hookInvoiceJSON{hookDetailJSON: toHookDetailJSON(inv), Sends: []hookSendJSON{},
		Reminders: hookRemindersJSON{On: inv.Reminders.On, StoppedAt: httpio.OrNullTime(inv.Reminders.StoppedAt),
			Emails: []hookReminderJSON{}}, History: []hookHistoryJSON{},
		Views: hookViewsJSON{Count: inv.Views.Count, FirstAt: httpio.OrNullTime(inv.Views.FirstAt),
			LastAt: httpio.OrNullTime(inv.Views.LastAt)}, Memo: httpio.OrNull(inv.Memo), Replaces: toHookRevisionJSON(inv.Replaces),
		ReopenUntil: httpio.OrNullTime(inv.ReopenUntil)}
	for _, s := range inv.Sends {
		out.Sends = append(out.Sends, toHookSendJSON(s))
	}
	for _, e := range inv.History {
		h := hookHistoryJSON{ID: e.ID, Kind: e.Kind, Actor: string(e.Actor),
			At: e.At.UTC().Format(time.RFC3339), OptionID: httpio.OrNull(e.Option), Amount: httpio.OrNull(e.Amount),
			Asset: httpio.OrNull(e.Asset), TxHash: httpio.OrNull(e.TxHash), Step: httpio.OrNull(e.Step), Field: httpio.OrNull(e.Field),
			From: httpio.OrNull(e.From), To: httpio.OrNull(e.To), Until: httpio.OrNull(e.Until)}
		if e.Invoice != "" {
			h.Related = &hookRevisionJSON{InvoiceID: e.Invoice, Number: e.Number}
		}
		out.History = append(out.History, h)
	}
	for _, r := range inv.Reminders.Emails {
		out.Reminders.Emails = append(out.Reminders.Emails, hookReminderJSON{Step: r.Step, hookSendJSON: toHookSendJSON(r)})
	}
	if r := inv.Retainer; r != nil {
		out.Retainer = &hookRetainerJSON{EndDate: httpio.OrNull(r.EndDate), NextDueDate: httpio.OrNull(r.NextDue),
			NextOn: httpio.OrNull(r.NextOn), StoppedAt: httpio.OrNullTime(r.StoppedAt)}
	}
	if w := inv.SettlementWait; w != nil {
		out.SettlementWait = &hookSettlementWaitJSON{Kind: w.Kind, Until: httpio.OrNullTime(w.Until)}
		if w.Kind == invoice.WaitFinalizing {
			left := int64(w.TimeLeft / time.Second)
			out.SettlementWait.SecondsLeft = &left
		}
	}
	return out
}

func toHookDetailJSON(inv invoice.Invoice) hookDetailJSON {
	out := hookDetailJSON{hookBaseJSON: toHookBaseJSON(inv), PaidAt: httpio.OrNullTime(inv.PaidAt),
		SettledAt: httpio.OrNullTime(inv.SettledAt), CanceledAt: httpio.OrNullTime(inv.CanceledAt), Options: []hookOptionJSON{},
		Lines: []hookLineJSON{}, NextCheckAt: httpio.OrNullTime(inv.NextCheckAt), Updates: []hookUpdateJSON{},
		ReplacedBy: toHookRevisionJSON(inv.ReplacedBy), CrossChain: toHookCrossChainJSON(inv.CrossChain),
		CrossChainOn: inv.CrossChainOn, Deposits: toHookDepositsJSON(inv.Deposits),
		DepositSummary: toHookDepositSummaryJSON(inv.DepositSummary)}
	for _, u := range inv.Updates {
		out.Updates = append(out.Updates, hookUpdateJSON{At: u.At.UTC().Format(time.RFC3339), Field: u.Field,
			From: httpio.OrNull(u.From), To: httpio.OrNull(u.To)})
	}
	for _, o := range inv.Options {
		out.Options = append(out.Options, hookOptionJSON{ClosesAt: o.ClosesAt.Format(time.RFC3339),
			Amounts: toHookAmountsJSON(o.Amounts), OptionID: o.ID, ChainID: o.ChainID, Network: o.Network, Token: o.Token,
			Symbol: o.Symbol, Decimals: o.Decimals, Amount: o.Amount.String(), hookFeesJSON: toHookFeesJSON(o.Amount, o.Fees),
			ReceiveAddress: o.ReceiveAddress, Deposits: toHookDepositsJSON(o.Deposits),
			DepositSummary: toHookDepositSummaryJSON(o.DepositSummary)})
	}
	for _, l := range inv.Lines {
		out.Lines = append(out.Lines, hookLineJSON{Description: l.Description, Quantity: l.Quantity,
			UnitPrice: l.UnitPrice.String(), Amount: l.Amount.String()})
	}
	return out
}

func toHookBaseJSON(inv invoice.Invoice) hookBaseJSON {
	metadata := inv.Metadata
	if metadata == nil {
		metadata = map[string]string{}
	}
	out := hookBaseJSON{Amounts: toHookAmountsJSON(inv.Amounts), Purpose: inv.Purpose, DocumentKind: inv.DocumentKind,
		LinkID: httpio.OrNull(inv.LinkID), InvoiceID: inv.ID, PayToken: httpio.OrNull(inv.PayToken), OptionID: inv.OptionID,
		OptionLocked: inv.OptionLocked, PickedOptionID: httpio.OrNull(inv.PickedOptionID), OptionCount: inv.OptionCount,
		Confirming: inv.Confirming, Closed: inv.Closed, Number: inv.Number, Title: httpio.OrNull(inv.Title),
		Note: httpio.OrNull(inv.Note), DueDate: httpio.OrNull(inv.DueDate), SupplyDate: httpio.OrNull(inv.SupplyDate),
		Reference: httpio.OrNull(inv.Reference), Metadata: metadata,
		Client: hookClientJSON{Name: httpio.OrNull(inv.ClientName), Email: httpio.OrNull(inv.ClientEmail),
			Address: httpio.OrNull(inv.ClientAddress), Country: httpio.OrNull(inv.ClientCountry),
			TaxID: httpio.OrNull(inv.ClientTaxID)},
		SenderName: httpio.OrNull(inv.SenderName), ReturnURL: httpio.OrNull(inv.ReturnURL), ChainID: inv.ChainID,
		Livemode: inv.Livemode, Token: inv.Token, Amount: inv.Amount.String(), hookFeesJSON: toHookFeesJSON(inv.Amount, inv.Fees),
		Recipient: inv.Recipient, Factory: inv.Factory, ReceiveAddress: inv.ReceiveAddress,
		ExpiresAt: inv.ExpiresAt.Format(time.RFC3339), ClosesAt: inv.ClosesAt.Format(time.RFC3339),
		SettleDeadline: inv.SettleDeadline.Format(time.RFC3339), PaymentStatus: inv.PaymentStatus,
		SettlementStatus: inv.SettlementStatus, RefundStatus: inv.RefundStatus, State: inv.State, Wallet: inv.Wallet,
		SettlementTxHash: httpio.OrNull(inv.SettlementTxHash), CreatedAt: inv.CreatedAt.UTC().Format(time.RFC3339)}
	if a := inv.Agreed; a != nil {
		out.AgreedValue = &hookAgreedJSON{Currency: a.Currency, Amount: strconv.FormatInt(a.Amount, 10),
			Decimals: a.Decimals, Date: a.Date}
	}
	if i := inv.Issuer; i != nil {
		out.Issuer = &hookIssuerJSON{Name: i.Name, Address: i.Address, Country: i.Country, TaxID: httpio.OrNull(i.TaxID),
			Email: i.Email}
	}
	if inv.StoreID != "" {
		out.Brand = &hookBrandJSON{StoreID: inv.StoreID, Color: httpio.OrNull(inv.BrandColor)}
		if inv.LogoAt != nil {
			out.Brand.LogoAt = httpio.OrNullTime(*inv.LogoAt)
		}
		out.Store = &hookStoreJSON{StoreID: inv.StoreID, Name: inv.StoreName}
	}
	return out
}

func toHookAmountsJSON(a *ledger.Amounts) *hookAmountsJSON {
	if a == nil {
		return nil
	}
	return &hookAmountsJSON{ReconciliationStatus: a.ReconciliationStatus, Receiver: a.Receiver.String(),
		Payable: a.Payable.String(), Held: a.Held.String(), Settled: a.Settled.String(), Fees: a.Fees.String(),
		Refunded: a.Refunded.String(), ObservedRefunded: a.ObservedRefunded.String(),
		LastReturnTxHash: httpio.OrNull(a.LastReturnTxHash), Unreconciled: a.Unreconciled,
		HasPolicyException: a.HasPolicyException}
}

func toHookFeesJSON(amount *big.Int, f invoice.Fees) hookFeesJSON {
	return hookFeesJSON{NetworkFee: f.Network.String(), PlatformFee: f.Platform.String(), NetAmount: f.Net(amount).String(),
		FeesPaidBy: f.PaidBy}
}

func toHookDepositSummaryJSON(summary *invoice.DepositSummary) *hookDepositSummaryJSON {
	if summary == nil {
		return nil
	}
	return &hookDepositSummaryJSON{Count: summary.Count, OnTimeAmount: summary.OnTimeAmount.String(),
		LateAmount: summary.LateAmount.String(), PendingAmount: summary.PendingAmount.String()}
}

func toHookDepositsJSON(deposits []invoice.Deposit) []hookDepositJSON {
	out := []hookDepositJSON{}
	for _, d := range deposits {
		dj := hookDepositJSON{TxHash: d.TxHash, LogIndex: d.LogIndex, From: d.From, Amount: d.Amount.String(),
			BlockNumber: d.BlockNumber, BlockTime: d.BlockTime.Format(time.RFC3339), Status: d.Status, Late: d.Late,
			BlocksLeft: d.BlocksLeft, BlocksTotal: d.BlocksTotal, SecondsLeft: int64(d.TimeLeft / time.Second)}
		if d.Paid != nil {
			dj.Paid = httpio.OrNull(d.Paid.String())
		}
		out = append(out, dj)
	}
	return out
}

func toHookRevisionJSON(r *invoice.Revision) *hookRevisionJSON {
	if r == nil {
		return nil
	}
	return &hookRevisionJSON{InvoiceID: r.ID, Number: r.Number, PayToken: httpio.OrNull(r.PayToken)}
}

func toHookCrossChainJSON(c *invoice.CrossChainPayment) *hookCrossChainJSON {
	if c == nil {
		return nil
	}
	amount := func(n *big.Int) *string {
		if n == nil {
			return nil
		}
		s := n.String()
		return &s
	}
	at := func(t *time.Time) *string {
		if t == nil {
			return nil
		}
		return httpio.OrNullTime(*t)
	}
	return &hookCrossChainJSON{Provider: "near_intents", QuoteID: c.QuoteID, AssetID: c.Asset, Blockchain: c.Blockchain,
		Symbol: c.Symbol, CoingeckoID: httpio.OrNull(c.CoingeckoID), Decimals: c.Decimals,
		DepositAddress: c.DepositAddress, RefundTo: c.RefundTo,
		AmountIn: c.AmountIn.String(), MinAmountIn: c.MinAmountIn.String(), AmountOut: c.AmountOut.String(),
		Status: c.Status, Deposited: amount(c.Deposited), Delivered: amount(c.Delivered), Refunded: amount(c.Refunded),
		RefundReason: httpio.OrNull(c.RefundReason), OriginTxs: c.OriginTxs, DestinationTxs: c.DestinationTxs,
		ShownUntil: c.ShownUntil.Format(time.RFC3339), Deadline: c.Deadline.Format(time.RFC3339),
		CreatedAt: c.CreatedAt.Format(time.RFC3339), DepositSeenAt: at(c.DepositSeenAt), ConvertedAt: at(c.ConvertedAt),
		Signed: c.Signed}
}

func toHookSendJSON(s invoice.Send) hookSendJSON {
	return hookSendJSON{RequestedAt: s.RequestedAt.Format(time.RFC3339), SentAt: httpio.OrNullTime(s.SentAt),
		FailedAt: httpio.OrNullTime(s.FailedAt)}
}
