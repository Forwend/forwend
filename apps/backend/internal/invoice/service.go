package invoice

import (
	"errors"
	"fmt"
	"math/big"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/intents"
	"github.com/forwend/forwend/apps/backend/internal/profile"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Service struct {
	pool          *pgxpool.Pool
	now           func() time.Time
	quotes        Quoter // nil: no fees (SetPricing)
	plan          FeePlan
	crossChain    *intents.Client // nil: cross-chain off
	crossChainOff bool            // SetCrossChain(nil); unset reads the profile's switch
	dry           dryQuotes
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}

func (s *Service) currentTime() time.Time {
	if s.now != nil {
		return s.now()
	}
	return time.Now()
}

// invoiceColumns reads FROM invoicesWithMeta: the main row's number and details with the current option's terms.
var invoiceColumns = `invoices.id, invoices.option_id, invoices.chosen_id IS NOT NULL,
	(SELECT count(*) FROM invoices o WHERE o.id = invoices.id OR o.main_id = invoices.id), invoices.number,
	coalesce(invoices.title, ''), coalesce(invoices.note, ''),
	coalesce(to_char(invoices.due_date, 'YYYY-MM-DD'), ''), coalesce(invoices.client_name, ''), coalesce(invoices.client_email, ''),
	coalesce(invoices.client_address, ''), coalesce(invoices.sender_name, ''), invoices.issuer_name,
	coalesce(invoices.issuer_address, ''), coalesce(invoices.issuer_country, ''),
	coalesce(invoices.issuer_tax_id, ''), coalesce(invoices.issuer_email, ''), coalesce(invoices.return_url, ''),
	invoices.chain_id, invoices.token_contract, invoices.amount::text, invoices.recipient_address,
	invoices.factory_address, invoices.receive_address,
	invoices.expires_at, invoices.settle_deadline, invoices.payment_status, invoices.settlement_status, invoices.refund_status,
	coalesce((SELECT tx_hash FROM receiver_outflows o WHERE o.invoice_id = invoices.option_id AND o.kind = 'settlement'
           AND o.ledger_transaction_id IS NOT NULL),
  (SELECT tx_hash FROM settlement_intents s WHERE s.invoice_id = invoices.option_id AND s.status = 'confirmed'), ''),
	invoices.created_at, coalesce(invoices.client_country, ''), coalesce(invoices.client_tax_id, ''),
` + ConfirmingSQL + `, ` + ClosedSQL + `, invoices.canceled_at,
	coalesce(to_char(invoices.supply_date, 'YYYY-MM-DD'), ''), coalesce(invoices.reference, ''),
	invoices.agreed_currency, invoices.agreed_amount,
	invoices.agreed_decimals, to_char(invoices.agreed_date, 'YYYY-MM-DD'), coalesce(invoices.pay_token, ''),
	CASE WHEN invoices.chosen_id IS NULL THEN
        (SELECT max(o.closes_at) FROM invoices o WHERE o.id = invoices.id OR o.main_id = invoices.id)
        ELSE invoices.closes_at END, invoices.receiver_deployed_at,
	coalesce(invoices.store_id::text, ''), coalesce(invoice_store.name, ''),
	coalesce(invoice_store.brand_color, ''), invoice_store.logo_at,
	invoice_chain.livemode, invoice_chain.name,
	coalesce(invoices.metadata, '{}'), invoices.purpose, invoices.document_kind,
	coalesce(invoices.link_id::text, ''),
	invoice_token.symbol, invoice_token.decimals,
 ` + PaymentStateSQL + `, ` + WalletSQL + `,
	coalesce(invoices.picked_id, ''),
	invoices.network_fee::text, invoices.platform_fee::text, invoices.fees_paid_by`

// Aliased as invoices, so filters written for the table work on the view.
const invoicesCurrent = "invoices_current invoices"

// invoicesWithMeta joins store, chain and token metadata once per row instead of running correlated subqueries.
const invoicesWithMeta = `invoices_current invoices
	LEFT JOIN stores invoice_store ON invoice_store.id = invoices.store_id
	JOIN chains invoice_chain ON invoice_chain.chain_id = invoices.chain_id
	JOIN tokens invoice_token ON invoice_token.chain_id = invoices.chain_id AND invoice_token.contract = invoices.token_contract`

func scanInvoice(row pgx.Row) (Invoice, error) {
	var inv Invoice
	var amount, networkFee, platformFee, feesPaidBy string
	var expiresAt, settleDeadline, closesAt int64
	var issuerName *string
	var canceledAt *time.Time
	var issuer profile.Issuer
	var agreedCurrency, agreedDate *string
	var agreedAmount *int64
	var agreedDecimals *int
	dest := []any{&inv.ID, &inv.OptionID, &inv.OptionLocked, &inv.OptionCount, &inv.Number, &inv.Title, &inv.Note, &inv.DueDate, &inv.ClientName,
		&inv.ClientEmail, &inv.ClientAddress, &inv.SenderName, &issuerName, &issuer.Address, &issuer.Country, &issuer.TaxID,
		&issuer.Email, &inv.ReturnURL, &inv.ChainID, &inv.Token, &amount, &inv.Recipient, &inv.Factory,
		&inv.ReceiveAddress, &expiresAt, &settleDeadline, &inv.PaymentStatus, &inv.SettlementStatus, &inv.RefundStatus,
		&inv.SettlementTxHash, &inv.CreatedAt, &inv.ClientCountry, &inv.ClientTaxID, &inv.Confirming, &inv.Closed, &canceledAt,
		&inv.SupplyDate, &inv.Reference, &agreedCurrency, &agreedAmount, &agreedDecimals, &agreedDate, &inv.PayToken,
		&closesAt, &inv.receiverDeployedAt, &inv.StoreID, &inv.StoreName, &inv.BrandColor, &inv.LogoAt,
		&inv.Livemode, &inv.Network, &inv.Metadata, &inv.Purpose, &inv.DocumentKind, &inv.LinkID, &inv.Symbol, &inv.Decimals,
		&inv.State, &inv.Wallet, &inv.PickedOptionID, &networkFee, &platformFee, &feesPaidBy}
	if err := row.Scan(dest...); errors.Is(err, pgx.ErrNoRows) {
		return Invoice{}, ErrNotFound
	} else if err != nil {
		return Invoice{}, fmt.Errorf("read invoice: %w", err)
	}
	if issuerName != nil {
		issuer.Name = *issuerName
		inv.Issuer = &issuer
	}
	// The table holds all four or none.
	if agreedCurrency != nil {
		inv.Agreed = &AgreedValue{Currency: *agreedCurrency, Amount: *agreedAmount, Decimals: *agreedDecimals,
			Date: *agreedDate}
	}
	if canceledAt != nil {
		inv.CanceledAt = *canceledAt
	}
	inv.Amount, _ = new(big.Int).SetString(amount, 10)
	inv.Fees = scanFees(networkFee, platformFee, feesPaidBy)
	inv.ExpiresAt, inv.SettleDeadline = time.Unix(expiresAt, 0).UTC(), time.Unix(settleDeadline, 0).UTC()
	inv.ClosesAt = time.Unix(closesAt, 0).UTC()
	return inv, nil
}

func hexID(id [32]byte) string {
	return fmt.Sprintf("0x%x", id[:])
}
