package moneyapi

import (
	"encoding/csv"
	"fmt"
	"log/slog"
	"math/big"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/activity"
	"github.com/forwend/forwend/apps/backend/internal/document"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/mid"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
	"github.com/forwend/forwend/apps/backend/internal/profile"
)

func getActivity(activities *activity.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		limit, err := httpio.IntQuery(r, "limit", activity.DefaultLimit)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		q, err := httpio.SearchQuery(r)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		query := r.URL.Query()
		page, err := activities.List(r.Context(), r.PathValue("profileId"), query.Get("cursor"), limit, query.Get("status"), query.Get("state"), q)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := activityJSON{Items: []activityItemJSON{}}
		if page.NextCursor != "" {
			out.NextCursor = &page.NextCursor
		}
		for _, it := range page.Items {
			out.Items = append(out.Items, activityItemJSON{PaymentStatus: it.PaymentStatus, Confirming: it.Confirming, Kind: it.Kind, At: it.At.UTC().Format(time.RFC3339Nano),
				InvoiceID: it.InvoiceID, assetJSON: toAssetJSON(it.Asset), Amount: it.Amount.String(),
				Status: it.Status, TxHash: it.TxHash, OptionCount: it.OptionCount,
				Closed: it.Closed, Held: it.Held, MerchantAmount: optionalAmount(it.MerchantAmount),
				HeldAmount: optionalAmount(it.HeldAmount), Number: it.Number,
				Reference: httpio.OrNull(it.Reference), ClientName: httpio.OrNull(it.ClientName), Title: httpio.OrNull(it.Title)})
		}
		httpio.WriteJSON(w, http.StatusOK, out)
	}
}

func getTransactions(activities *activity.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		limit, err := httpio.IntQuery(r, "limit", activity.DefaultLimit)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		q, err := httpio.SearchQuery(r)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		query := r.URL.Query()
		page, err := activities.Transfers(r.Context(), r.PathValue("profileId"), query.Get("cursor"), limit,
			query.Get("direction"), q)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := transactionsJSON{Items: []transactionJSON{}}
		if page.NextCursor != "" {
			out.NextCursor = &page.NextCursor
		}
		for _, t := range page.Items {
			out.Items = append(out.Items, toTransactionJSON(t))
		}
		httpio.WriteJSON(w, http.StatusOK, out)
	}
}

var transactionsCSVHeader = []string{"Date (UTC)", "Direction", "Amount", "Token", "Network", "Counterparty",
	"Transaction", "Status", "USD value", "Classification", "Invoice", "Client"}

func getTransactionsCSV(activities *activity.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		from, to, err := httpio.DayRange(r.URL.Query().Get("from"), r.URL.Query().Get("to"))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		var currency string
		cw := csv.NewWriter(w)
		cw.UseCRLF = true
		var header, row []string
		started := false
		err = activities.ExportTransfers(r.Context(), r.PathValue("profileId"), from, to, func(value string) error {
			currency = value
			header = slices.Clone(transactionsCSVHeader)
			if currency != "" {
				header = append(header, currency+" value", "ECB rate date")
			}
			header = append(header, "Payment ID", "Settlement fees")
			row = make([]string, 0, len(header))
			w.Header().Set("Content-Type", "text/csv; charset=utf-8")
			w.Header().Set("Content-Disposition", `attachment; filename="transactions.csv"`)
			w.Header().Set("Cache-Control", "no-store")
			w.WriteHeader(http.StatusOK)
			started = true
			return cw.Write(header)
		}, func(t activity.Transfer) error {
			invoice, client := "", ""
			if t.Invoice != nil {
				invoice, client = document.Number(t.Invoice.Number), httpio.CSVText(t.Invoice.ClientName)
			}
			row = append(row[:0], t.At.Format(time.RFC3339), t.Direction, document.Decimal(t.Amount, t.Decimals),
				t.Symbol, document.NetworkName(t.ChainID), t.Counterparty, t.TxHash, t.Status,
				t.USDValue().FloatString(t.Decimals), t.Classification(), invoice, client)
			if currency != "" {
				amount, day, ok := t.RecordsValue()
				if ok {
					row = append(row, amount, day.Format(time.DateOnly))
				} else {
					row = append(row, "", "")
				}
			}
			paymentID, fees := "", ""
			if t.Payment != nil {
				paymentID = t.Payment.ID
				if t.Payment.Fees != nil {
					fees = document.Decimal(t.Payment.Fees, t.Decimals)
				}
			}
			row = append(row, paymentID, fees)
			return cw.Write(row)
		})
		if err != nil {
			if !started {
				httpio.WriteError(w, r, err)
				return
			}
			slog.Error("stream transactions csv", "pattern", r.Pattern, "err", err)
			panic(http.ErrAbortHandler)
		}
		cw.Flush()
		if err := cw.Error(); err != nil {
			slog.Error("flush transactions csv", "pattern", r.Pattern, "err", err)
			panic(http.ErrAbortHandler)
		}
	}
}

func putTransactionLabel(activities *activity.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Label *string `json:"label"`
		}
		if err := httpio.DecodeJSON(w, r, &body); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		// Postgres bigint: a larger number is no transfer.
		chainID, err := strconv.ParseUint(r.PathValue("chainId"), 10, 63)
		if err != nil {
			httpio.WriteError(w, r, activity.ErrNotFound)
			return
		}
		logIndex, err := strconv.ParseUint(r.PathValue("logIndex"), 10, 63)
		if err != nil {
			httpio.WriteError(w, r, activity.ErrNotFound)
			return
		}
		label := ""
		if body.Label != nil {
			label = *body.Label
		}
		if err := activities.SetLabel(r.Context(), r.PathValue("profileId"), chainID, r.PathValue("txHash"), logIndex,
			label); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

type recordsCurrencyJSON struct {
	Currency *string `json:"currency"`
}

func getRecordsCurrency(activities *activity.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		currency, err := activities.RecordsCurrency(r.Context(), r.PathValue("profileId"))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		httpio.WriteJSON(w, http.StatusOK, recordsCurrencyJSON{Currency: httpio.OrNull(currency)})
	}
}

func putRecordsCurrency(activities *activity.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var body recordsCurrencyJSON
		if err := httpio.DecodeJSON(w, r, &body); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		currency := ""
		if body.Currency != nil {
			currency = *body.Currency
		}
		if err := activities.SetRecordsCurrency(r.Context(), r.PathValue("profileId"), currency); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

func getStatement(activities *activity.Service, profiles *profile.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		q, id := r.URL.Query(), r.PathValue("profileId")
		if q.Get("from") == "" || q.Get("to") == "" {
			httpio.WriteError(w, r, fmt.Errorf("%w: from and to are both required", activity.ErrInvalid))
			return
		}
		from, to, err := httpio.DayRange(q.Get("from"), q.Get("to"))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		holder, err := profiles.BillingDetails(r.Context(), id)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		live := mid.ProfileAccess(r).Livemode
		s := document.Statement{Holder: holder.Issuer, From: from, To: to.AddDate(0, 0, -1),
			Issued: time.Now().UTC().Truncate(time.Second), Test: live != nil && !*live}
		// AI agent payments are one line per UTC day, network and token, rounded once: a 0.001 USD payment
		// would be a 0.00 line, and a busy route would fill the PDF.
		type agentDay struct {
			line, count int
			sum         activity.Transfer
		}
		agents := map[string]*agentDay{}
		err = activities.ExportTransfers(r.Context(), id, from, to, func(currency string) error {
			s.Currency = currency
			s.Decimals = invoice.AgreedCurrencies[currency]
			return nil
		}, func(t activity.Transfer) error {
			if t.Status != "confirmed" {
				return nil
			}
			switch t.Classification() {
			case activity.ClassAgentPayment:
				key := t.At.Format(time.DateOnly) + " " + strconv.FormatUint(t.ChainID, 10) + " " + t.Token
				if day, ok := agents[key]; ok {
					day.sum.Amount = new(big.Int).Add(day.sum.Amount, t.Amount)
					day.count++
				} else {
					// The newest payment of the day places the line; the day shares one ECB rate.
					agents[key] = &agentDay{line: len(s.Lines), count: 1, sum: t}
					s.Lines = append(s.Lines, document.StatementLine{})
				}
			case activity.ClassInvoice, activity.ClassPayment, activity.LabelIncome:
				s.Lines = append(s.Lines, statementLine(t))
			case activity.ClassUnclassified, activity.ClassPaymentException:
				s.Unclassified++
			}
			return nil
		})
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		for _, day := range agents {
			l := statementLine(day.sum)
			if day.count > 1 {
				l.What, l.TxHash, l.Payments = strconv.Itoa(day.count)+" AI agent payments", "", day.count
			}
			s.Lines[day.line] = l
		}
		slices.Reverse(s.Lines) // oldest first
		sw := &statementWriter{w: w}
		if err := document.WriteStatementPDF(sw, s); err != nil {
			if !sw.wrote {
				httpio.WriteError(w, r, err)
				return
			}
			slog.Error("stream statement pdf", "pattern", r.Pattern, "err", err)
			panic(http.ErrAbortHandler)
		}
	}
}

type statementWriter struct {
	w     http.ResponseWriter
	wrote bool
}

func (s *statementWriter) Write(p []byte) (int, error) {
	if !s.wrote {
		s.wrote = true
		h := s.w.Header()
		h.Set("Content-Type", "application/pdf")
		h.Set("Content-Disposition", `attachment; filename="statement.pdf"`)
		h.Set("Cache-Control", "no-store")
		h.Set("X-Content-Type-Options", "nosniff")
	}
	return s.w.Write(p)
}

func statementLine(t activity.Transfer) document.StatementLine {
	what := "Income"
	if t.Payment != nil {
		what = "Payment"
	} else if t.Classification() == activity.ClassAgentPayment {
		what = "AI agent payment"
	}
	if i := t.Invoice; i != nil {
		what = document.Number(i.Number)
		if i.ClientName != "" {
			what += " · " + i.ClientName
		}
	}
	// FloatString rounds halves away from zero, which for money in is half up; its digits are always an integer.
	cents, _ := new(big.Int).SetString(new(big.Rat).Mul(t.USDValue(), big.NewRat(100, 1)).FloatString(0), 10)
	l := document.StatementLine{At: t.At, What: what, ChainID: t.ChainID, TxHash: t.TxHash, USDCents: cents,
		Amount: document.Amount(t.Amount, t.Decimals, t.Symbol)}
	if amount, _, ok := t.RecordsValue(); ok {
		// The value is already rounded to the currency's decimals: without the point it is in minor units.
		l.Other, _ = new(big.Int).SetString(strings.Replace(amount, ".", "", 1), 10)
	}
	return l
}
