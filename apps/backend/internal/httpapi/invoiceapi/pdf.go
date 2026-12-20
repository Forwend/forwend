package invoiceapi

import (
	"bytes"
	"container/list"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"hash"
	"math/big"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/document"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/intents"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
	"github.com/forwend/forwend/apps/backend/internal/ledger"
	"github.com/forwend/forwend/apps/backend/internal/profile"
)

const pdfCacheBytes = 16 << 20

type pdfCacheEntry struct {
	key  string
	data []byte
}

type pdfCache struct {
	mu       sync.Mutex
	maxBytes int
	size     int
	order    *list.List
	entries  map[string]*list.Element
}

func newPDFCache(maxBytes int) *pdfCache {
	return &pdfCache{maxBytes: maxBytes, order: list.New(), entries: make(map[string]*list.Element)}
}

func (c *pdfCache) get(key string) ([]byte, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	el, ok := c.entries[key]
	if !ok {
		return nil, false
	}
	c.order.MoveToFront(el)
	return el.Value.(*pdfCacheEntry).data, true
}

func (c *pdfCache) put(key string, data []byte) {
	if len(data) == 0 || len(data) > c.maxBytes {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if el, ok := c.entries[key]; ok {
		entry := el.Value.(*pdfCacheEntry)
		c.size += len(data) - len(entry.data)
		entry.data = data
		c.order.MoveToFront(el)
	} else {
		el := c.order.PushFront(&pdfCacheEntry{key: key, data: data})
		c.entries[key] = el
		c.size += len(data)
	}
	for c.size > c.maxBytes {
		back := c.order.Back()
		if back == nil {
			break
		}
		entry := back.Value.(*pdfCacheEntry)
		c.order.Remove(back)
		delete(c.entries, entry.key)
		c.size -= len(entry.data)
	}
}

func invoicePDF(invoices *invoice.Service, profiles *profile.Service, webURL string, cache *pdfCache) http.HandlerFunc {
	return servePDF(invoices, profiles, webURL, "invoice", cache, document.Invoice)
}

func receiptPDF(invoices *invoice.Service, profiles *profile.Service, webURL string, cache *pdfCache) http.HandlerFunc {
	return servePDF(invoices, profiles, webURL, "receipt", cache,
		func(inv invoice.Invoice, link string, logo []byte, _ time.Time) ([]byte, error) {
			return document.Receipt(inv, link, logo)
		})
}

func servePDF(invoices *invoice.Service, profiles *profile.Service, webURL, kind string, cache *pdfCache,
	render func(invoice.Invoice, string, []byte, time.Time) ([]byte, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		inv, err := invoices.Get(r.Context(), r.PathValue("payToken"))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		if kind == "invoice" && inv.DocumentKind == invoice.DocumentNone {
			httpio.WriteError(w, r, invoice.ErrNotFound)
			return
		}
		if kind == "receipt" && inv.PaymentStatus != ledger.Paid {
			httpio.WriteError(w, r, document.ErrNotPaid)
			return
		}
		now := time.Now()
		payLink := invoice.PayURL(webURL, inv.PayToken)
		digest := pdfDigest(inv, payLink, kind, now)
		etag := `"` + digest + `"`
		if (r.Method == http.MethodGet || r.Method == http.MethodHead) && ifNoneMatch(r.Header.Get("If-None-Match"), etag) {
			w.Header().Set("ETag", etag)
			w.Header().Set("Cache-Control", "private, no-cache")
			w.WriteHeader(http.StatusNotModified)
			return
		}
		pdf, ok := cache.get(digest)
		if !ok {
			var logo []byte
			if inv.LogoAt != nil {
				if logo, _, err = profiles.StoreLogo(r.Context(), inv.StoreID); err != nil && !errors.Is(err, profile.ErrNoLogo) {
					httpio.WriteError(w, r, err)
					return
				}
			}
			pdf, err = render(inv, payLink, logo, now)
			if err != nil {
				httpio.WriteError(w, r, err)
				return
			}
			if inv.LogoAt == nil || logo != nil {
				cache.put(digest, pdf)
			}
		}
		w.Header().Set("ETag", etag)
		w.Header().Set("Cache-Control", "private, no-cache")
		w.Header().Set("Content-Type", "application/pdf")
		name := "forwend-" + kind
		if number := document.InvoiceNumber(inv); number != "" {
			name = "forwend-" + number + "-" + kind
		}
		w.Header().Set("Content-Disposition", `attachment; filename="`+name+`.pdf"`)
		http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(pdf))
	}
}

// pdfDigest hashes every field document.Invoice or document.Receipt renders, so 304 and cache hits skip
// logo reads and PDF rendering without changing a receipt's ETag on settlement.
func pdfDigest(inv invoice.Invoice, payLink, kind string, now time.Time) string {
	h := sha256.New()
	var buf [8]byte
	writeStr := func(s string) {
		binary.LittleEndian.PutUint64(buf[:], uint64(len(s)))
		h.Write(buf[:])
		h.Write([]byte(s))
	}
	writeBool := func(b bool) {
		if b {
			h.Write([]byte{1})
		} else {
			h.Write([]byte{0})
		}
	}
	writeInt := func(n int64) {
		binary.LittleEndian.PutUint64(buf[:], uint64(n))
		h.Write(buf[:])
	}
	writeUint := func(n uint64) {
		binary.LittleEndian.PutUint64(buf[:], n)
		h.Write(buf[:])
	}
	writeBig := func(n *big.Int) {
		writeBool(n != nil)
		if n != nil {
			writeStr(n.String())
		}
	}
	writeTime := func(t time.Time) {
		writeBool(!t.IsZero())
		if !t.IsZero() {
			writeStr(t.UTC().Format(time.RFC3339Nano))
		}
	}
	writeStr("pdf-v1")
	writeStr(kind)
	writeStr(inv.ID)
	writeStr(string(inv.DocumentKind))
	writeBool(inv.Number != nil)
	if inv.Number != nil {
		writeInt(*inv.Number)
	}
	writeBool(inv.Livemode)
	writeStr(inv.StoreID)
	writeBool(inv.LogoAt != nil)
	if inv.LogoAt != nil {
		writeTime(*inv.LogoAt)
	}
	writeStr(inv.BrandColor)
	writeStr(inv.Reference)
	writeStr(inv.SenderName)
	writeBool(inv.Issuer != nil)
	if inv.Issuer != nil {
		writeStr(inv.Issuer.Name)
		writeStr(inv.Issuer.Address)
		writeStr(inv.Issuer.Country)
		writeStr(inv.Issuer.TaxID)
		writeStr(inv.Issuer.Email)
	}
	writeStr(inv.ClientName)
	writeStr(inv.ClientAddress)
	writeStr(inv.ClientCountry)
	writeStr(inv.ClientTaxID)
	writeStr(inv.Title)
	writeStr(inv.SupplyDate)
	writeTime(inv.CreatedAt)
	writeBig(inv.Amount)
	writeInt(int64(inv.Decimals))
	writeStr(inv.Symbol)
	writeBool(len(inv.Options) > 1)
	lineDec, lineSym := inv.Decimals, inv.Symbol
	for _, o := range inv.Options {
		if o.ID == inv.ID {
			lineDec, lineSym = o.Decimals, o.Symbol
			break
		}
	}
	writeInt(int64(lineDec))
	writeStr(lineSym)
	writeStr(inv.Fees.PaidBy)
	writeBig(inv.Fees.Network)
	writeBig(inv.Fees.Platform)
	writeInt(int64(len(inv.Lines)))
	for _, l := range inv.Lines {
		writeStr(l.Description)
		writeStr(l.Quantity)
		writeBig(l.UnitPrice)
		writeBig(l.Amount)
	}
	writeBool(inv.Agreed != nil)
	if inv.Agreed != nil {
		writeStr(inv.Agreed.Currency)
		writeInt(inv.Agreed.Amount)
		writeInt(int64(inv.Agreed.Decimals))
		writeStr(inv.Agreed.Date)
	}
	writeStr(inv.PaymentStatus)
	writeRecordsState(h, inv)

	if kind == "invoice" {
		writeStr(inv.Note)
		writeStr(inv.DueDate)
		writeTime(inv.ClosesAt)
		writeTime(inv.CanceledAt)
		writeTime(inv.PaidAt)
		writeBool(inv.OptionLocked)
		writeUint(inv.ChainID)
		writeStr(inv.Token)
		writeStr(payLink)
		if inv.PaymentStatus != ledger.Paid {
			closed := inv.Closed || inv.PaymentStatus == ledger.Expired || inv.PaymentStatus == ledger.ExpiredPartiallyPaid
			writeBool(closed)
			writeBool(inv.Confirming)
			writeBool(inv.Amounts != nil)
			if inv.Amounts != nil {
				writeBig(inv.Amounts.Payable)
				if closed {
					writeBig(inv.Amounts.Held)
				} else {
					writeBool(inv.DepositSummary != nil)
					if inv.DepositSummary != nil {
						writeBig(inv.DepositSummary.PendingAmount)
					}
				}
			}
			if !closed && inv.PaymentStatus != ledger.Canceled && inv.DueDate != "" {
				writeStr(now.UTC().Format(time.DateOnly))
			}
		}
	} else {
		writeTime(inv.PaidAt)
		writeStr(payLink)
		if c := inv.CrossChain; c != nil && c.Status == intents.Success && c.OptionID == inv.OptionID {
			writeBool(true)
			sent := c.Deposited
			if sent == nil {
				sent = c.AmountIn
			}
			writeBig(sent)
			writeInt(int64(c.Decimals))
			writeStr(c.Symbol)
			writeStr(c.Blockchain)
		} else {
			writeBool(false)
		}
		writeInt(int64(len(inv.Options)))
		for _, o := range inv.Options {
			writeBool(o.ID == inv.OptionID)
			writeUint(o.ChainID)
			writeInt(int64(o.Decimals))
			writeStr(o.Symbol)
			writeBool(o.DepositSummary != nil && o.DepositSummary.Count > int64(len(o.Deposits)))
			writeBool(o.Amounts != nil)
			if o.Amounts != nil {
				booked := new(big.Int).Add(o.Amounts.Payable, o.Amounts.Held)
				booked.Add(booked, o.Amounts.Settled)
				booked.Add(booked, o.Amounts.Fees)
				booked.Add(booked, o.Amounts.Refunded)
				writeBig(booked)
				writeBig(o.Amounts.Held)
				writeBig(o.Amounts.Refunded)
				writeStr(o.Amounts.LastReturnTxHash)
			}
			writeInt(int64(len(o.Deposits)))
			for _, dep := range o.Deposits {
				writeTime(dep.BlockTime)
				writeBig(dep.Amount)
				writeBig(dep.Paid)
				writeStr(dep.TxHash)
			}
		}
	}
	sum := h.Sum(nil)
	return hex.EncodeToString(sum[:16])
}

func writeRecordsState(h hash.Hash, inv invoice.Invoice) {
	switch a := inv.Amounts; {
	case a == nil:
		h.Write([]byte{0})
	case a.ReconciliationStatus == ledger.ReconciliationReview:
		h.Write([]byte{1})
	case a.ReconciliationStatus == ledger.ReconciliationPending && len(inv.Deposits) > 0:
		h.Write([]byte{2})
	default:
		h.Write([]byte{0})
	}
}

func ifNoneMatch(header, etag string) bool {
	s := strings.TrimSpace(header)
	if s == "" {
		return false
	}
	if s == "*" {
		return true
	}
	want := strings.TrimPrefix(etag, "W/")
	for s != "" {
		s = strings.TrimLeft(s, " \t,")
		if s == "" {
			break
		}
		if s[0] == '*' {
			return true
		}
		if strings.HasPrefix(s, "W/") {
			s = s[2:]
		}
		if len(s) == 0 || s[0] != '"' {
			break
		}
		end := strings.IndexByte(s[1:], '"')
		if end < 0 {
			break
		}
		if s[:end+2] == want {
			return true
		}
		s = s[end+2:]
	}
	return false
}
