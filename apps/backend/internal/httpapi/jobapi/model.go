package jobapi

import (
	"time"

	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
	"github.com/forwend/forwend/apps/backend/internal/job"
)

type createJobBody struct {
	Title    string `json:"title"`
	Scope    string `json:"scope"`
	Payments []struct {
		Title     string `json:"title"`
		AmountUSD string `json:"amountUsd"`
		DueDays   int    `json:"dueDays"`
		OnAccept  bool   `json:"onAccept"`
	} `json:"payments"`
	Client struct {
		Name    string `json:"name"`
		Email   string `json:"email"`
		Address string `json:"address"`
		Country string `json:"country"`
		TaxID   string `json:"taxId"`
	} `json:"client"`
}

type acceptBody struct {
	Name  string `json:"name"`
	Email string `json:"email"`
}

// jobTermsJSON is what the owner and the client both read of a job.
type jobTermsJSON struct {
	Title        string  `json:"title"`
	Scope        *string `json:"scope"`
	TotalUSD     string  `json:"totalUsd"`
	AcceptedName *string `json:"acceptedName"`
	AcceptedAt   *string `json:"acceptedAt"`
	CreatedAt    string  `json:"createdAt"`
}

// publicJobJSON is the client's quote page: the owner's pages read the issuer and pay links elsewhere.
type publicJobJSON struct {
	jobTermsJSON
	Issuer   issuerJSON    `json:"issuer"`
	Payments []paymentJSON `json:"payments"`
}

type jobJSON struct {
	JobID string `json:"jobId"`
	Token string `json:"token"`
	jobTermsJSON
	Payments      []ownerPaymentJSON `json:"payments"`
	Client        clientJSON         `json:"client"`
	AcceptedEmail *string            `json:"acceptedEmail"`
}

type jobPaymentJSON struct {
	Position     int     `json:"position"`
	Title        string  `json:"title"`
	AmountUSD    string  `json:"amountUsd"`
	DueDays      int     `json:"dueDays"`
	OnAccept     bool    `json:"onAccept"`
	InvoiceID    *string `json:"invoiceId"`
	Number       *int64  `json:"number"`
	Status       *string `json:"status"`
	DoneAt       *string `json:"doneAt"`
	DeliveryLink *string `json:"deliveryLink"`
	InvoicedAt   *string `json:"invoicedAt"`
	PaidAt       *string `json:"paidAt"`
	ProposedAt   *string `json:"proposedAt"` // null for the quote's payments
	AcceptedName *string `json:"acceptedName"`
	AcceptedAt   *string `json:"acceptedAt"`
}

type paymentJSON struct {
	jobPaymentJSON
	PayToken *string `json:"payToken"`
}

type ownerPaymentJSON struct {
	jobPaymentJSON
	AcceptedEmail *string `json:"acceptedEmail"`
	ClientEmailed bool    `json:"clientEmailed"`
}

type issuerJSON struct {
	Name    string  `json:"name"`
	Address string  `json:"address"`
	Country string  `json:"country"`
	TaxID   *string `json:"taxId"`
	Email   string  `json:"email"`
}

type clientJSON struct {
	Name    string  `json:"name"`
	Email   string  `json:"email"`
	Address *string `json:"address"`
	Country *string `json:"country"`
	TaxID   *string `json:"taxId"`
}

type jobSummaryJSON struct {
	JobID      string  `json:"jobId"`
	Title      string  `json:"title"`
	ClientName string  `json:"clientName"`
	TotalUSD   string  `json:"totalUsd"`
	Payments   int     `json:"payments"`
	Paid       int     `json:"paid"`
	AcceptedAt *string `json:"acceptedAt"`
	CreatedAt  string  `json:"createdAt"`
}

func toJobTermsJSON(j job.Job) jobTermsJSON {
	return jobTermsJSON{Title: j.Title, Scope: httpio.OrNull(j.Scope), TotalUSD: invoice.USD(j.TotalCents()),
		AcceptedName: httpio.OrNull(j.AcceptedName), AcceptedAt: httpio.OrNullTime(j.AcceptedAt),
		CreatedAt: j.CreatedAt.Format(time.RFC3339)}
}

func toJobPaymentJSON(p job.Payment) jobPaymentJSON {
	out := jobPaymentJSON{Position: p.Position, Title: p.Title, AmountUSD: invoice.USD(p.AmountCents), DueDays: p.DueDays,
		OnAccept: p.OnAccept, InvoiceID: httpio.OrNull(p.InvoiceID), Status: httpio.OrNull(p.Status),
		DoneAt: httpio.OrNullTime(p.DoneAt), DeliveryLink: httpio.OrNull(p.DeliveryLink),
		InvoicedAt: httpio.OrNullTime(p.InvoicedAt), PaidAt: httpio.OrNullTime(p.PaidAt),
		ProposedAt: proposedAt(p.ProposedAt), AcceptedName: httpio.OrNull(p.AcceptedName),
		AcceptedAt: httpio.OrNullTime(p.AcceptedAt)}
	if p.InvoiceID != "" {
		out.Number = &p.Number
	}
	return out
}

func toPublicJobJSON(j job.Job) publicJobJSON {
	out := publicJobJSON{jobTermsJSON: toJobTermsJSON(j),
		Issuer: issuerJSON{Name: j.Issuer.Name, Address: j.Issuer.Address, Country: j.Issuer.Country,
			TaxID: httpio.OrNull(j.Issuer.TaxID), Email: j.Issuer.Email}, Payments: []paymentJSON{}}
	for _, p := range j.Payments {
		out.Payments = append(out.Payments, paymentJSON{jobPaymentJSON: toJobPaymentJSON(p),
			PayToken: httpio.OrNull(p.PayToken)})
	}
	return out
}

// proposedAt keeps microseconds: the client's accept names the change by it.
func proposedAt(t time.Time) *string {
	if t.IsZero() {
		return nil
	}
	return httpio.OrNull(t.Format(time.RFC3339Nano))
}

func toJobJSON(j job.Job) jobJSON {
	c := j.Client
	out := jobJSON{JobID: j.ID, Token: j.Token, jobTermsJSON: toJobTermsJSON(j), Payments: []ownerPaymentJSON{},
		Client: clientJSON{Name: c.Name, Email: c.Email, Address: httpio.OrNull(c.Address),
			Country: httpio.OrNull(c.Country), TaxID: httpio.OrNull(c.TaxID)},
		AcceptedEmail: httpio.OrNull(j.AcceptedEmail)}
	for _, p := range j.Payments {
		out.Payments = append(out.Payments, ownerPaymentJSON{jobPaymentJSON: toJobPaymentJSON(p),
			AcceptedEmail: httpio.OrNull(p.AcceptedEmail), ClientEmailed: p.ClientEmailed})
	}
	return out
}

func toJobSummaryJSON(s job.Summary) jobSummaryJSON {
	return jobSummaryJSON{JobID: s.ID, Title: s.Title, ClientName: s.ClientName, TotalUSD: invoice.USD(s.TotalCents),
		Payments: s.Payments, Paid: s.Paid, AcceptedAt: httpio.OrNullTime(s.AcceptedAt),
		CreatedAt: s.CreatedAt.Format(time.RFC3339)}
}
