package invoiceapi

import (
	"encoding/json"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/paymentio"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
)

type createInvoiceBody struct {
	ChainID     uint64           `json:"chainId"`
	Token       string           `json:"token"`
	Amount      string           `json:"amount"`
	AmountUSD   string           `json:"amountUsd"`
	ExpiresIn   *int64           `json:"expiresIn"`
	FeesPaidBy  string           `json:"feesPaidBy"` // "": the profile's choice
	Title       string           `json:"title"`
	Note        string           `json:"note"`
	DueDate     string           `json:"dueDate"`
	SupplyDate  string           `json:"supplyDate"`
	Reference   string           `json:"reference"`
	SenderName  string           `json:"senderName"`
	ReturnURL   string           `json:"returnUrl"`
	Reminders   bool             `json:"reminders"`
	Lines       []paymentio.Line `json:"lines"`
	AgreedValue *struct {
		Currency string `json:"currency"`
		Amount   string `json:"amount"`
		Date     string `json:"date"`
	} `json:"agreedValue"`
	Repeat *struct {
		EndDate string `json:"endDate"`
	} `json:"repeat"`
	Replaces string          `json:"replaces"`
	Metadata json.RawMessage `json:"metadata"`
	StoreID  string          `json:"storeId"`
	Client   struct {
		Name    string `json:"name"`
		Email   string `json:"email"`
		Address string `json:"address"`
		Country string `json:"country"`
		TaxID   string `json:"taxId"`
	} `json:"client"`
}

// invoiceRowJSON is an invoice in its owner's list, which the web polls.
type invoiceRowJSON struct {
	InvoiceID     string            `json:"invoiceId"`
	PayToken      *string           `json:"payToken"`
	OptionCount   int               `json:"optionCount"`
	Confirming    bool              `json:"confirming"`
	Closed        bool              `json:"closed"`
	Number        *int64            `json:"number"` // null for a link invoice before its first deposit
	Title         *string           `json:"title"`
	Note          *string           `json:"note"`
	DueDate       *string           `json:"dueDate"`
	Client        rowClientJSON     `json:"client"`
	Store         *rowStoreJSON     `json:"store,omitempty"`
	Metadata      map[string]string `json:"metadata"` // {} when none was sent
	ChainID       uint64            `json:"chainId"`
	Token         string            `json:"token"`
	Amount        string            `json:"amount"`
	ClosesAt      string            `json:"closesAt"` // expiresAt, or the reopened close
	PaymentStatus string            `json:"paymentStatus"`
	State         string            `json:"state,omitempty"`
	CreatedAt     string            `json:"createdAt"`
}

type rowClientJSON struct {
	Name  *string `json:"name"`
	Email *string `json:"email"`
}

type rowStoreJSON struct {
	Name string `json:"name"`
}

type invoicesJSON struct {
	Items      []invoiceRowJSON `json:"items"`
	NextCursor *string          `json:"nextCursor"`
}

func toInvoiceRowJSON(inv invoice.Invoice) invoiceRowJSON {
	out := invoiceRowJSON{InvoiceID: inv.ID, PayToken: httpio.OrNull(inv.PayToken), OptionCount: inv.OptionCount,
		Confirming: inv.Confirming, Closed: inv.Closed, Number: inv.Number, Title: httpio.OrNull(inv.Title),
		Note: httpio.OrNull(inv.Note), DueDate: httpio.OrNull(inv.DueDate), Metadata: metadataOf(inv),
		Client:  rowClientJSON{Name: httpio.OrNull(inv.ClientName), Email: httpio.OrNull(inv.ClientEmail)},
		ChainID: inv.ChainID, Token: inv.Token, Amount: inv.Amount.String(), ClosesAt: inv.ClosesAt.Format(time.RFC3339),
		PaymentStatus: inv.PaymentStatus, State: inv.State, CreatedAt: inv.CreatedAt.UTC().Format(time.RFC3339)}
	if inv.StoreID != "" {
		out.Store = &rowStoreJSON{Name: inv.StoreName}
	}
	return out
}

func metadataOf(inv invoice.Invoice) map[string]string {
	if inv.Metadata == nil {
		return map[string]string{}
	}
	return inv.Metadata
}

// ownerInvoiceJSON is an invoice as its owner reads it: the detail page, create, cancel, reopen and send.
// The pay page's terms (recipient, factory, receive addresses) stay out: that page reads its own route.
type ownerInvoiceJSON struct {
	DepositSummary *ownerDepositSummaryJSON  `json:"depositSummary,omitempty"`
	Amounts        *paymentio.InvoiceAmounts `json:"amounts,omitempty"`
	LinkID         *string                   `json:"linkId,omitempty"`
	InvoiceID      string                    `json:"invoiceId"`
	PayToken       *string                   `json:"payToken"`
	OptionID       string                    `json:"optionId"`
	OptionLocked   bool                      `json:"optionLocked"`
	OptionCount    int                       `json:"optionCount"`
	Confirming     bool                      `json:"confirming"`
	Closed         bool                      `json:"closed"`
	Number         *int64                    `json:"number"`
	Title          *string                   `json:"title"`
	Note           *string                   `json:"note"`
	DueDate        *string                   `json:"dueDate"`
	SupplyDate     *string                   `json:"supplyDate"`
	Reference      *string                   `json:"reference"`
	AgreedValue    *paymentio.Agreed         `json:"agreedValue"`
	Client         clientJSON                `json:"client"`
	Store          *storeJSON                `json:"store,omitempty"`
	Metadata       map[string]string         `json:"metadata"` // {} when none was sent
	Issuer         *issuerJSON               `json:"issuer"`
	SenderName     *string                   `json:"senderName"`
	ReturnURL      *string                   `json:"returnUrl"`
	ChainID        uint64                    `json:"chainId"`
	Livemode       bool                      `json:"livemode"`
	Token          string                    `json:"token"`
	Amount         string                    `json:"amount"`
	paymentio.OptionFees
	ExpiresAt        string                     `json:"expiresAt"`
	ClosesAt         string                     `json:"closesAt"` // expiresAt, or the reopened close
	PaymentStatus    string                     `json:"paymentStatus"`
	SettlementStatus string                     `json:"settlementStatus"`
	State            string                     `json:"state,omitempty"`
	CreatedAt        string                     `json:"createdAt"`
	PaidAt           *string                    `json:"paidAt"`
	SettledAt        *string                    `json:"settledAt"`
	CanceledAt       *string                    `json:"canceledAt"`
	Deposits         []paymentio.InvoiceDeposit `json:"deposits"`
	Options          []ownerOptionJSON          `json:"options"`
	Lines            []paymentio.InvoiceLine    `json:"lines"`       // base units of the invoice's option
	NextCheckAt      *string                    `json:"nextCheckAt"` // null: Check status may run now
	ReplacedBy       *revisionJSON              `json:"replacedBy"`
	CrossChain       *crossChainJSON            `json:"crossChain"`
	SettlementWait   *settlementWaitJSON        `json:"settlementWait"`
	Sends            []sendJSON                 `json:"sends"`
	Reminders        remindersJSON              `json:"reminders"`
	Retainer         *retainerJSON              `json:"retainer"`
	History          []historyJSON              `json:"history"`
	Views            viewsJSON                  `json:"views"`
	Memo             *string                    `json:"memo"`
	Replaces         *revisionJSON              `json:"replaces"`
	ReopenUntil      *string                    `json:"reopenUntil"`
}

type clientJSON struct {
	Name    *string `json:"name"`
	Email   *string `json:"email"`
	Address *string `json:"address"`
	Country *string `json:"country"`
	TaxID   *string `json:"taxId"`
}

type storeJSON struct {
	StoreID string `json:"storeId"`
	Name    string `json:"name"`
}

type issuerJSON struct {
	Name    string  `json:"name"`
	Address string  `json:"address"`
	Country string  `json:"country"`
	TaxID   *string `json:"taxId"`
	Email   string  `json:"email"`
}

type ownerDepositSummaryJSON struct {
	OnTimeAmount string `json:"onTimeAmount"`
	LateAmount   string `json:"lateAmount"`
}

type ownerOptionJSON struct {
	Amounts  *paymentio.InvoiceAmounts `json:"amounts,omitempty"`
	OptionID string                    `json:"optionId"`
	ChainID  uint64                    `json:"chainId"`
	Token    string                    `json:"token"`
	Symbol   string                    `json:"symbol"`
	Decimals int                       `json:"decimals"`
	Amount   string                    `json:"amount"`
	paymentio.OptionFees
	Deposits []paymentio.InvoiceDeposit `json:"deposits"`
}

// revisionJSON is the other invoice of a Revise.
type revisionJSON struct {
	InvoiceID string `json:"invoiceId"`
	Number    int64  `json:"number"`
}

func toRevisionJSON(r *invoice.Revision) *revisionJSON {
	if r == nil {
		return nil
	}
	return &revisionJSON{InvoiceID: r.ID, Number: r.Number}
}

// crossChainJSON is a NEAR Intents payment as the owner's details show it.
type crossChainJSON struct {
	Blockchain  string  `json:"blockchain"`
	Symbol      string  `json:"symbol"`
	CoingeckoID *string `json:"coingeckoId"`
	Decimals    int     `json:"decimals"`
	AmountIn    string  `json:"amountIn"`
	Deposited   *string `json:"deposited"`
	Status      string  `json:"status"`
}

type viewsJSON struct {
	Count   int64   `json:"count"`
	FirstAt *string `json:"firstAt"`
	LastAt  *string `json:"lastAt"`
}

type historyJSON struct {
	ID      int64        `json:"id"`
	Kind    string       `json:"kind"`
	Actor   string       `json:"actor"`
	At      string       `json:"at"`
	Step    *string      `json:"step"`
	Field   *string      `json:"field"`
	From    *string      `json:"from"`
	To      *string      `json:"to"`
	Until   *string      `json:"until"`
	Related *relatedJSON `json:"related"`
}

// relatedJSON is the other invoice of a Revise, as the history names it.
type relatedJSON struct {
	Number int64 `json:"number"`
}

type retainerJSON struct {
	EndDate     *string `json:"endDate"`
	NextDueDate *string `json:"nextDueDate"`
	NextOn      *string `json:"nextOn"`
	StoppedAt   *string `json:"stoppedAt"`
}

type sendJSON struct {
	RequestedAt string  `json:"requestedAt"`
	SentAt      *string `json:"sentAt"`
	FailedAt    *string `json:"failedAt"`
}

type remindersJSON struct {
	On        bool           `json:"on"`
	StoppedAt *string        `json:"stoppedAt"`
	Emails    []reminderJSON `json:"emails"`
}

type reminderJSON struct {
	Step string `json:"step"`
	sendJSON
}

func toSendJSON(s invoice.Send) sendJSON {
	return sendJSON{RequestedAt: s.RequestedAt.Format(time.RFC3339), SentAt: httpio.OrNullTime(s.SentAt),
		FailedAt: httpio.OrNullTime(s.FailedAt)}
}

type settlementWaitJSON struct {
	Kind        string  `json:"kind"`
	Until       *string `json:"until"`
	SecondsLeft *int64  `json:"secondsLeft"`
}

func toOwnerInvoiceJSON(inv invoice.Invoice) ownerInvoiceJSON {
	out := ownerInvoiceJSON{Amounts: paymentio.FromInvoiceAmounts(inv.Amounts), LinkID: httpio.OrNull(inv.LinkID),
		InvoiceID: inv.ID, PayToken: httpio.OrNull(inv.PayToken), OptionID: inv.OptionID, OptionLocked: inv.OptionLocked,
		OptionCount: inv.OptionCount, Confirming: inv.Confirming, Closed: inv.Closed, Number: inv.Number,
		Title: httpio.OrNull(inv.Title), Note: httpio.OrNull(inv.Note), DueDate: httpio.OrNull(inv.DueDate),
		SupplyDate: httpio.OrNull(inv.SupplyDate), Reference: httpio.OrNull(inv.Reference),
		AgreedValue: paymentio.FromAgreed(inv.Agreed),
		Client: clientJSON{Name: httpio.OrNull(inv.ClientName), Email: httpio.OrNull(inv.ClientEmail),
			Address: httpio.OrNull(inv.ClientAddress), Country: httpio.OrNull(inv.ClientCountry),
			TaxID: httpio.OrNull(inv.ClientTaxID)},
		Metadata: metadataOf(inv), SenderName: httpio.OrNull(inv.SenderName), ReturnURL: httpio.OrNull(inv.ReturnURL),
		ChainID: inv.ChainID, Livemode: inv.Livemode, Token: inv.Token, Amount: inv.Amount.String(),
		OptionFees: paymentio.FromOptionFees(inv.Fees), ExpiresAt: inv.ExpiresAt.Format(time.RFC3339),
		ClosesAt: inv.ClosesAt.Format(time.RFC3339), PaymentStatus: inv.PaymentStatus,
		SettlementStatus: inv.SettlementStatus, State: inv.State, CreatedAt: inv.CreatedAt.UTC().Format(time.RFC3339),
		PaidAt: httpio.OrNullTime(inv.PaidAt), SettledAt: httpio.OrNullTime(inv.SettledAt),
		CanceledAt: httpio.OrNullTime(inv.CanceledAt), Deposits: paymentio.InvoiceDeposits(inv.Deposits),
		Options: []ownerOptionJSON{}, Lines: paymentio.InvoiceLines(inv.Lines),
		NextCheckAt: httpio.OrNullTime(inv.NextCheckAt), ReplacedBy: toRevisionJSON(inv.ReplacedBy), Sends: []sendJSON{},
		Reminders: remindersJSON{On: inv.Reminders.On, StoppedAt: httpio.OrNullTime(inv.Reminders.StoppedAt),
			Emails: []reminderJSON{}}, History: []historyJSON{},
		Views: viewsJSON{Count: inv.Views.Count, FirstAt: httpio.OrNullTime(inv.Views.FirstAt),
			LastAt: httpio.OrNullTime(inv.Views.LastAt)}, Memo: httpio.OrNull(inv.Memo), Replaces: toRevisionJSON(inv.Replaces),
		ReopenUntil: httpio.OrNullTime(inv.ReopenUntil)}
	if d := inv.DepositSummary; d != nil {
		out.DepositSummary = &ownerDepositSummaryJSON{OnTimeAmount: d.OnTimeAmount.String(),
			LateAmount: d.LateAmount.String()}
	}
	if i := inv.Issuer; i != nil {
		out.Issuer = &issuerJSON{Name: i.Name, Address: i.Address, Country: i.Country, TaxID: httpio.OrNull(i.TaxID),
			Email: i.Email}
	}
	if inv.StoreID != "" {
		out.Store = &storeJSON{StoreID: inv.StoreID, Name: inv.StoreName}
	}
	if c := inv.CrossChain; c != nil {
		out.CrossChain = &crossChainJSON{Blockchain: c.Blockchain, Symbol: c.Symbol,
			CoingeckoID: httpio.OrNull(c.CoingeckoID), Decimals: c.Decimals,
			AmountIn: c.AmountIn.String(), Deposited: paymentio.Units(c.Deposited), Status: c.Status}
	}
	for _, o := range inv.Options {
		out.Options = append(out.Options, ownerOptionJSON{Amounts: paymentio.FromInvoiceAmounts(o.Amounts),
			OptionID: o.ID, ChainID: o.ChainID, Token: o.Token, Symbol: o.Symbol, Decimals: o.Decimals,
			Amount: o.Amount.String(), OptionFees: paymentio.FromOptionFees(o.Fees),
			Deposits: paymentio.InvoiceDeposits(o.Deposits)})
	}
	for _, s := range inv.Sends {
		out.Sends = append(out.Sends, toSendJSON(s))
	}
	for _, e := range inv.History {
		h := historyJSON{ID: e.ID, Kind: e.Kind, Actor: string(e.Actor), At: e.At.UTC().Format(time.RFC3339),
			Step: httpio.OrNull(e.Step), Field: httpio.OrNull(e.Field), From: httpio.OrNull(e.From), To: httpio.OrNull(e.To),
			Until: httpio.OrNull(e.Until)}
		if e.Invoice != "" {
			h.Related = &relatedJSON{Number: e.Number}
		}
		out.History = append(out.History, h)
	}
	for _, r := range inv.Reminders.Emails {
		out.Reminders.Emails = append(out.Reminders.Emails, reminderJSON{Step: r.Step, sendJSON: toSendJSON(r)})
	}
	if r := inv.Retainer; r != nil {
		out.Retainer = &retainerJSON{EndDate: httpio.OrNull(r.EndDate), NextDueDate: httpio.OrNull(r.NextDue),
			NextOn: httpio.OrNull(r.NextOn), StoppedAt: httpio.OrNullTime(r.StoppedAt)}
	}
	if w := inv.SettlementWait; w != nil {
		out.SettlementWait = &settlementWaitJSON{Kind: w.Kind, Until: httpio.OrNullTime(w.Until)}
		if w.Kind == invoice.WaitFinalizing {
			left := int64(w.TimeLeft / time.Second)
			out.SettlementWait.SecondsLeft = &left
		}
	}
	return out
}

type recheckJSON struct {
	OptionID    *string  `json:"optionId,omitempty"`
	OnChain     string   `json:"onChain"`
	Recorded    string   `json:"recorded"`
	Rescanning  bool     `json:"rescanning"`
	NextCheckAt string   `json:"nextCheckAt"`
	Unreadable  []uint64 `json:"unreadable"`
}

type stoppedJSON struct {
	Number int64   `json:"number"`
	From   *string `json:"from"`
}

type owedListJSON struct {
	Items  []owedJSON      `json:"items"`
	Count  int             `json:"count"`
	Totals []owedTotalJSON `json:"totals"`
}

// ChainID and Token tell apart the held rows of one invoice.
type owedJSON struct {
	Kind        string  `json:"kind"`
	InvoiceID   string  `json:"invoiceId"`
	Number      *int64  `json:"number"`
	Reference   *string `json:"reference"`
	Title       *string `json:"title"`
	ClientName  *string `json:"clientName"`
	DueDate     *string `json:"dueDate"`
	DaysLate    int     `json:"daysLate"`
	OptionCount int     `json:"optionCount"`
	ChainID     uint64  `json:"chainId"`
	Token       string  `json:"token"`
	Symbol      string  `json:"symbol"`
	Decimals    int     `json:"decimals"`
	Amount      string  `json:"amount"`
}

type owedTotalJSON struct {
	Decimals int    `json:"decimals"`
	Amount   string `json:"amount"`
}

type eventsJSON struct {
	Items []eventJSON `json:"items"`
}

type eventJSON struct {
	Title     *string `json:"title"`
	ID        int64   `json:"id"`
	Kind      string  `json:"kind"`
	InvoiceID string  `json:"invoiceId"`
	Number    *int64  `json:"number"`
	ChainID   uint64  `json:"chainId"`
	Symbol    string  `json:"symbol"`
	Decimals  int     `json:"decimals"`
	Amount    string  `json:"amount"`
	At        string  `json:"at"`
}
