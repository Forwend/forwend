package invoiceapi

import (
	"encoding/json"
	"math/big"
	"slices"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/finality"
	"github.com/forwend/forwend/apps/backend/internal/history"
	"github.com/forwend/forwend/apps/backend/internal/intents"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
	"github.com/forwend/forwend/apps/backend/internal/ledger"
	"github.com/forwend/forwend/apps/backend/internal/profile"
	"github.com/forwend/forwend/apps/backend/internal/webhook"
)

// fullInvoice sets every optional part, so each key of the webhook body appears.
func fullInvoice() invoice.Invoice {
	n := big.NewInt
	at := time.Date(2026, 11, 1, 12, 0, 0, 0, time.UTC)
	number := int64(7)
	amounts := &ledger.Amounts{ReconciliationStatus: "ok", Receiver: n(1), Payable: n(1), Held: n(0), Settled: n(1),
		Fees: n(0), Refunded: n(0), ObservedRefunded: n(0), LastReturnTxHash: "0xaa"}
	deposits := []invoice.Deposit{{TxHash: "0xbb", From: "0xcc", Amount: n(5), BlockTime: at, Status: "confirmed",
		Paid: n(5), Progress: finality.Progress{BlocksLeft: 1, TimeLeft: time.Second}, BlocksTotal: 3}}
	summary := &invoice.DepositSummary{Count: 1, OnTimeAmount: n(5), LateAmount: n(0), PendingAmount: n(0)}
	fees := invoice.Fees{Network: n(1), Platform: n(1), PaidBy: "owner"}
	revision := &invoice.Revision{ID: "0x01", Number: 6, PayToken: "ab"}
	usdc := chain.Asset{ChainID: 84532, Token: "0x12", Symbol: "USDC", Decimals: 6}
	return invoice.Invoice{
		Details: invoice.Details{Title: "t", Note: "n", DueDate: "2026-11-02", SupplyDate: "2026-11-01", Reference: "r",
			Agreed:     &invoice.AgreedValue{Currency: "EUR", Amount: 100, Decimals: 2, Date: "2026-11-01"},
			ClientName: "c", ClientEmail: "c@example.com", ClientAddress: "a", ClientCountry: "DE", ClientTaxID: "x",
			SenderName: "s", ReturnURL: "https://example.com", Metadata: map[string]string{"order": "1"}},
		Purpose: invoice.PurposeCheckout, DocumentKind: invoice.DocumentInvoice, LinkID: "l", ID: "0x02", PayToken: "cd",
		OptionID: "0x02", PickedOptionID: "0x03", OptionCount: 2, Number: &number,
		Issuer: &profile.Issuer{Name: "i", Address: "a", Country: "DE", TaxID: "t", Email: "i@example.com"},
		Lines:  []invoice.Line{{Description: "d", Quantity: "1.00", UnitPrice: n(5), Amount: n(5)}},
		Asset:  usdc, Amounts: amounts, Amount: n(5), Fees: fees, Recipient: "0xdd", Factory: "0xee",
		ReceiveAddress: "0xff", ExpiresAt: at, ClosesAt: at, SettleDeadline: at, PaymentStatus: "paid",
		SettlementStatus: "settled", RefundStatus: "none", SettlementTxHash: "0x11", CreatedAt: at, Deposits: deposits,
		DepositSummary: summary, PaidAt: at, SettledAt: at, CanceledAt: at, NextCheckAt: at,
		Options: []invoice.Option{{ID: "0x03", Asset: usdc, Network: "base", Amount: n(5), Fees: fees,
			ReceiveAddress: "0xff", Deposits: deposits, DepositSummary: summary, Amounts: amounts, ClosesAt: at}},
		SettlementWait: &invoice.SettlementWait{Kind: invoice.WaitFinalizing, TimeLeft: time.Minute},
		Sends:          []invoice.Send{{RequestedAt: at, SentAt: at}},
		Reminders:      invoice.Reminders{On: true, Emails: []invoice.Send{{Step: "due", RequestedAt: at}}},
		Retainer:       &invoice.Retainer{EndDate: "2027-01-01"},
		History: []invoice.HistoryEvent{{ID: 1, Kind: "invoice.revised", Actor: history.Owner, At: at,
			Data: history.Data{Invoice: "0x01", Number: 6}}},
		Views: invoice.Views{Count: 1, FirstAt: at, LastAt: at}, Memo: "m", Replaces: revision, ReopenUntil: at,
		Updates:    []invoice.Update{{At: at, Field: "dueDate", From: "2026-11-01", To: "2026-11-02"}},
		ReplacedBy: revision, StoreID: "s1", StoreName: "Shop", BrandColor: "#000000", LogoAt: &at, Livemode: true,
		CrossChain: &invoice.CrossChainPayment{QuoteID: "q", Asset: "nep141:x", AmountIn: n(1), MinAmountIn: n(1),
			AmountOut: n(1), Deposited: n(1), ShownUntil: at, Deadline: at, CreatedAt: at, DepositSeenAt: &at,
			OriginTxs: []intents.Tx{{Hash: "h", ExplorerURL: "u"}}, DestinationTxs: []intents.Tx{{Hash: "h"}},
			Signed: []byte(`{}`)},
		CrossChainOn: true, State: "paid", Wallet: "settled",
	}
}

// keyPaths lists every object key as a dotted path; [] marks array items.
func keyPaths(prefix string, v any, out map[string]bool) {
	switch v := v.(type) {
	case map[string]any:
		for k, child := range v {
			out[prefix+k] = true
			keyPaths(prefix+k+".", child, out)
		}
	case []any:
		for _, child := range v {
			keyPaths(strings.TrimSuffix(prefix, ".")+"[].", child, out)
		}
	}
}

// Merchants' servers parse deliveries; slimming the API answers must not change them.
func TestWebhookBodyKeepsItsKeys(t *testing.T) {
	body, err := EventBody(webhook.Event{ID: "e", Type: "invoice.held", Sequence: 1,
		Held: &webhook.Held{Amount: "1", Reason: "late", OptionID: "0x03"}}, fullInvoice())
	if err != nil {
		t.Fatal(err)
	}
	var decoded any
	if err := json.Unmarshal(body, &decoded); err != nil {
		t.Fatal(err)
	}
	found := map[string]bool{}
	keyPaths("", decoded, found)
	var got []string
	for k := range found {
		got = append(got, k)
	}
	sort.Strings(got)
	if !slices.Equal(got, webhookKeys) {
		t.Fatalf("webhook keys changed:\n got %q\nwant %q", got, webhookKeys)
	}
}

// webhookKeys is the delivered body as merchants' servers know it.
var webhookKeys = []string{
	"data",
	"data.held",
	"data.held.amount",
	"data.held.optionId",
	"data.held.reason",
	"data.invoice",
	"data.invoice.agreedValue",
	"data.invoice.agreedValue.amount",
	"data.invoice.agreedValue.currency",
	"data.invoice.agreedValue.date",
	"data.invoice.agreedValue.decimals",
	"data.invoice.amount",
	"data.invoice.amounts",
	"data.invoice.amounts.fees",
	"data.invoice.amounts.hasPolicyException",
	"data.invoice.amounts.held",
	"data.invoice.amounts.lastReturnTxHash",
	"data.invoice.amounts.observedRefunded",
	"data.invoice.amounts.payable",
	"data.invoice.amounts.receiver",
	"data.invoice.amounts.reconciliationStatus",
	"data.invoice.amounts.refunded",
	"data.invoice.amounts.settled",
	"data.invoice.amounts.unreconciled",
	"data.invoice.brand",
	"data.invoice.brand.color",
	"data.invoice.brand.logoAt",
	"data.invoice.brand.storeId",
	"data.invoice.canceledAt",
	"data.invoice.chainId",
	"data.invoice.client",
	"data.invoice.client.address",
	"data.invoice.client.country",
	"data.invoice.client.email",
	"data.invoice.client.name",
	"data.invoice.client.taxId",
	"data.invoice.closed",
	"data.invoice.closesAt",
	"data.invoice.confirming",
	"data.invoice.createdAt",
	"data.invoice.crossChain",
	"data.invoice.crossChain.amountIn",
	"data.invoice.crossChain.amountOut",
	"data.invoice.crossChain.assetId",
	"data.invoice.crossChain.blockchain",
	"data.invoice.crossChain.coingeckoId",
	"data.invoice.crossChain.convertedAt",
	"data.invoice.crossChain.createdAt",
	"data.invoice.crossChain.deadline",
	"data.invoice.crossChain.decimals",
	"data.invoice.crossChain.delivered",
	"data.invoice.crossChain.depositAddress",
	"data.invoice.crossChain.depositSeenAt",
	"data.invoice.crossChain.deposited",
	"data.invoice.crossChain.destinationTxs",
	"data.invoice.crossChain.destinationTxs[].explorerUrl",
	"data.invoice.crossChain.destinationTxs[].hash",
	"data.invoice.crossChain.minAmountIn",
	"data.invoice.crossChain.originTxs",
	"data.invoice.crossChain.originTxs[].explorerUrl",
	"data.invoice.crossChain.originTxs[].hash",
	"data.invoice.crossChain.provider",
	"data.invoice.crossChain.quoteId",
	"data.invoice.crossChain.refundReason",
	"data.invoice.crossChain.refundTo",
	"data.invoice.crossChain.refunded",
	"data.invoice.crossChain.shownUntil",
	"data.invoice.crossChain.signed",
	"data.invoice.crossChain.status",
	"data.invoice.crossChain.symbol",
	"data.invoice.crossChainOn",
	"data.invoice.depositSummary",
	"data.invoice.depositSummary.count",
	"data.invoice.depositSummary.lateAmount",
	"data.invoice.depositSummary.onTimeAmount",
	"data.invoice.depositSummary.pendingAmount",
	"data.invoice.deposits",
	"data.invoice.deposits[].amount",
	"data.invoice.deposits[].blockNumber",
	"data.invoice.deposits[].blockTime",
	"data.invoice.deposits[].blocksLeft",
	"data.invoice.deposits[].blocksTotal",
	"data.invoice.deposits[].from",
	"data.invoice.deposits[].late",
	"data.invoice.deposits[].logIndex",
	"data.invoice.deposits[].paid",
	"data.invoice.deposits[].secondsLeft",
	"data.invoice.deposits[].status",
	"data.invoice.deposits[].txHash",
	"data.invoice.documentKind",
	"data.invoice.dueDate",
	"data.invoice.expiresAt",
	"data.invoice.factory",
	"data.invoice.feesPaidBy",
	"data.invoice.history",
	"data.invoice.history[].actor",
	"data.invoice.history[].amount",
	"data.invoice.history[].asset",
	"data.invoice.history[].at",
	"data.invoice.history[].field",
	"data.invoice.history[].from",
	"data.invoice.history[].id",
	"data.invoice.history[].kind",
	"data.invoice.history[].optionId",
	"data.invoice.history[].related",
	"data.invoice.history[].related.invoiceId",
	"data.invoice.history[].related.number",
	"data.invoice.history[].related.payToken",
	"data.invoice.history[].step",
	"data.invoice.history[].to",
	"data.invoice.history[].txHash",
	"data.invoice.history[].until",
	"data.invoice.invoiceId",
	"data.invoice.issuer",
	"data.invoice.issuer.address",
	"data.invoice.issuer.country",
	"data.invoice.issuer.email",
	"data.invoice.issuer.name",
	"data.invoice.issuer.taxId",
	"data.invoice.lines",
	"data.invoice.lines[].amount",
	"data.invoice.lines[].description",
	"data.invoice.lines[].quantity",
	"data.invoice.lines[].unitPrice",
	"data.invoice.linkId",
	"data.invoice.livemode",
	"data.invoice.memo",
	"data.invoice.metadata",
	"data.invoice.metadata.order",
	"data.invoice.netAmount",
	"data.invoice.networkFee",
	"data.invoice.nextCheckAt",
	"data.invoice.note",
	"data.invoice.number",
	"data.invoice.optionCount",
	"data.invoice.optionId",
	"data.invoice.optionLocked",
	"data.invoice.options",
	"data.invoice.options[].amount",
	"data.invoice.options[].amounts",
	"data.invoice.options[].amounts.fees",
	"data.invoice.options[].amounts.hasPolicyException",
	"data.invoice.options[].amounts.held",
	"data.invoice.options[].amounts.lastReturnTxHash",
	"data.invoice.options[].amounts.observedRefunded",
	"data.invoice.options[].amounts.payable",
	"data.invoice.options[].amounts.receiver",
	"data.invoice.options[].amounts.reconciliationStatus",
	"data.invoice.options[].amounts.refunded",
	"data.invoice.options[].amounts.settled",
	"data.invoice.options[].amounts.unreconciled",
	"data.invoice.options[].chainId",
	"data.invoice.options[].closesAt",
	"data.invoice.options[].decimals",
	"data.invoice.options[].depositSummary",
	"data.invoice.options[].depositSummary.count",
	"data.invoice.options[].depositSummary.lateAmount",
	"data.invoice.options[].depositSummary.onTimeAmount",
	"data.invoice.options[].depositSummary.pendingAmount",
	"data.invoice.options[].deposits",
	"data.invoice.options[].deposits[].amount",
	"data.invoice.options[].deposits[].blockNumber",
	"data.invoice.options[].deposits[].blockTime",
	"data.invoice.options[].deposits[].blocksLeft",
	"data.invoice.options[].deposits[].blocksTotal",
	"data.invoice.options[].deposits[].from",
	"data.invoice.options[].deposits[].late",
	"data.invoice.options[].deposits[].logIndex",
	"data.invoice.options[].deposits[].paid",
	"data.invoice.options[].deposits[].secondsLeft",
	"data.invoice.options[].deposits[].status",
	"data.invoice.options[].deposits[].txHash",
	"data.invoice.options[].feesPaidBy",
	"data.invoice.options[].netAmount",
	"data.invoice.options[].network",
	"data.invoice.options[].networkFee",
	"data.invoice.options[].optionId",
	"data.invoice.options[].platformFee",
	"data.invoice.options[].receiveAddress",
	"data.invoice.options[].symbol",
	"data.invoice.options[].token",
	"data.invoice.paidAt",
	"data.invoice.payToken",
	"data.invoice.paymentStatus",
	"data.invoice.pickedOptionId",
	"data.invoice.platformFee",
	"data.invoice.purpose",
	"data.invoice.receiveAddress",
	"data.invoice.recipient",
	"data.invoice.reference",
	"data.invoice.refundStatus",
	"data.invoice.reminders",
	"data.invoice.reminders.emails",
	"data.invoice.reminders.emails[].failedAt",
	"data.invoice.reminders.emails[].requestedAt",
	"data.invoice.reminders.emails[].sentAt",
	"data.invoice.reminders.emails[].step",
	"data.invoice.reminders.on",
	"data.invoice.reminders.stoppedAt",
	"data.invoice.reopenUntil",
	"data.invoice.replacedBy",
	"data.invoice.replacedBy.invoiceId",
	"data.invoice.replacedBy.number",
	"data.invoice.replacedBy.payToken",
	"data.invoice.replaces",
	"data.invoice.replaces.invoiceId",
	"data.invoice.replaces.number",
	"data.invoice.replaces.payToken",
	"data.invoice.retainer",
	"data.invoice.retainer.endDate",
	"data.invoice.retainer.nextDueDate",
	"data.invoice.retainer.nextOn",
	"data.invoice.retainer.stoppedAt",
	"data.invoice.returnUrl",
	"data.invoice.senderName",
	"data.invoice.sends",
	"data.invoice.sends[].failedAt",
	"data.invoice.sends[].requestedAt",
	"data.invoice.sends[].sentAt",
	"data.invoice.settleDeadline",
	"data.invoice.settledAt",
	"data.invoice.settlementStatus",
	"data.invoice.settlementTxHash",
	"data.invoice.settlementWait",
	"data.invoice.settlementWait.kind",
	"data.invoice.settlementWait.secondsLeft",
	"data.invoice.settlementWait.until",
	"data.invoice.state",
	"data.invoice.store",
	"data.invoice.store.name",
	"data.invoice.store.storeId",
	"data.invoice.supplyDate",
	"data.invoice.title",
	"data.invoice.token",
	"data.invoice.updates",
	"data.invoice.updates[].at",
	"data.invoice.updates[].field",
	"data.invoice.updates[].from",
	"data.invoice.updates[].to",
	"data.invoice.views",
	"data.invoice.views.count",
	"data.invoice.views.firstAt",
	"data.invoice.views.lastAt",
	"data.invoice.wallet",
	"id",
	"livemode",
	"sequence",
	"timestamp",
	"type",
}
