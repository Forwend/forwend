package paymentapi

import (
	"encoding/csv"
	"log/slog"
	"math/big"
	"net/http"
	"strconv"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/document"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
)

var movementCSVHeader = []string{"Recorded at (UTC)", "Record state", "Movement ID", "Payment ID", "Option ID", "Store ID", "Store", "Source", "Live mode", "Document kind", "Invoice number", "Order reference", "Title",
	"Chain ID", "Network", "Token contract", "Token", "Decimals", "Movement kind", "Source amount (base units)", "Booked receiver movement (base units)", "Receiver delta (base units)", "Merchant payable delta (base units)", "Payer held delta (base units)",
	"Receiver USD delta", "Transaction hash", "Event log index", "Token transfer log index", "Block number", "Block hash", "Block time (UTC)", "From", "To", "Source status", "Source verified", "Verified block", "Verified block hash", "Policy exception", "Reconciliation status", "Paid with", "Paid with transaction"}

func exportMovements(invoices *invoice.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		query, err := readMovementQuery(r)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := csv.NewWriter(w)
		out.UseCRLF = true
		started := false
		err = invoices.ExportPaymentMovementsStream(r.Context(), r.PathValue("profileId"), query,
			func(at time.Time, count int) error {
				w.Header().Set("Content-Type", "text/csv; charset=utf-8")
				w.Header().Set("Content-Disposition", `attachment; filename="payment-movements.csv"`)
				w.Header().Set("X-Forwend-Snapshot-At", at.UTC().Format(time.RFC3339Nano))
				w.Header().Set("X-Forwend-Movement-Count", strconv.Itoa(count))
				w.WriteHeader(http.StatusOK)
				started = true
				return out.Write(movementCSVHeader)
			},
			func(movement invoice.PaymentMovement) error {
				return out.Write(movementCSV(movement))
			})
		if err != nil {
			if !started {
				httpio.WriteError(w, r, err)
				return
			}
			slog.Error("stream payment movements csv", "pattern", r.Pattern, "err", err)
			panic(http.ErrAbortHandler)
		}
		out.Flush()
		if err := out.Error(); err != nil {
			slog.Error("flush payment movements csv", "pattern", r.Pattern, "err", err)
			panic(http.ErrAbortHandler)
		}
	}
}

func movementCSV(movement invoice.PaymentMovement) []string {
	text := httpio.CSVText
	usd := ""
	if movement.ReceiverDelta != nil && movement.Decimals != nil {
		usd = document.Decimal(movement.ReceiverDelta, *movement.Decimals)
	}
	number, decimals := "", ""
	if movement.Number != nil {
		number = strconv.FormatInt(*movement.Number, 10)
	}
	if movement.Decimals != nil {
		decimals = strconv.Itoa(*movement.Decimals)
	}
	return []string{
		movement.RecordedAt.UTC().Format(time.RFC3339Nano),
		movement.State,
		movement.ID,
		movement.PaymentID,
		movement.OptionID,
		movement.StoreID,
		text(movement.StoreName),
		string(movement.Source),
		strconv.FormatBool(movement.Livemode),
		string(movement.DocumentKind),
		number,
		text(movement.Reference),
		text(movement.Title),
		strconv.FormatUint(movement.ChainID, 10),
		movement.Network,
		movement.Token,
		movement.Symbol,
		decimals,
		movement.Kind,
		amountCSV(movement.SourceAmount),
		amountCSV(movement.BookedAmount),
		amountCSV(movement.ReceiverDelta),
		amountCSV(movement.PayableDelta),
		amountCSV(movement.HeldDelta),
		usd,
		movement.TxHash,
		uintCSV(movement.LogIndex),
		uintCSV(movement.TransferLogIndex),
		uintCSV(movement.BlockNumber),
		movement.BlockHash,
		timeCSV(movement.BlockTime),
		movement.From,
		movement.To,
		movement.Status,
		strconv.FormatBool(movement.Verified),
		uintCSV(movement.VerifiedBlock),
		movement.VerifiedHash,
		text(movement.PolicyException),
		text(movement.ReconciliationError),
		paidWithCSV(movement.PaidWith),
		text(paidWithTx(movement.PaidWith)),
	}
}

func paidWithCSV(p *invoice.MovementPaidWith) string {
	if p == nil || p.Amount == nil {
		return ""
	}
	return httpio.CSVText(document.PaidWith(p.Amount, p.Decimals, p.Symbol, p.Blockchain))
}

func paidWithTx(p *invoice.MovementPaidWith) string {
	if p == nil {
		return ""
	}
	return p.TxHash
}

func amountCSV(amount *big.Int) string {
	if amount == nil {
		return ""
	}
	return amount.String()
}

func uintCSV(value *uint64) string {
	if value == nil {
		return ""
	}
	return strconv.FormatUint(*value, 10)
}

func timeCSV(value *time.Time) string {
	if value == nil {
		return ""
	}
	return value.UTC().Format(time.RFC3339Nano)
}
