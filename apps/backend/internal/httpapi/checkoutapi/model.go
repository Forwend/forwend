package checkoutapi

import (
	"encoding/json"

	"github.com/forwend/forwend/apps/backend/internal/httpapi/paymentio"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
)

type createBody struct {
	StoreID    string          `json:"storeId"`
	AmountUSD  string          `json:"amountUsd"`
	Reference  string          `json:"reference"`
	Title      string          `json:"title"`
	ExpiresIn  *int64          `json:"expiresIn"`
	FeesPaidBy string          `json:"feesPaidBy"` // "": the profile's choice
	ReturnURL  string          `json:"returnUrl"`
	Metadata   json.RawMessage `json:"metadata"`
	Customer   struct {
		Name  string `json:"name"`
		Email string `json:"email"`
	} `json:"customer"`
	Items []paymentio.Line `json:"items"`
}

type createdJSON struct {
	SessionID string             `json:"sessionId"`
	Payment   paymentio.Checkout `json:"payment"`
}

// readJSON is what a merchant's server checks before it ships an order.
type readJSON struct {
	Payment struct {
		PaymentStatus string  `json:"paymentStatus"`
		Reference     *string `json:"reference"`
	} `json:"payment"`
}

// sessionJSON is a checkout-sessions list item.
type sessionJSON struct {
	SessionID string                `json:"sessionId"`
	Status    invoice.CheckoutState `json:"status"`
	Payment   paymentio.Payment     `json:"payment"`
}

func toJSON(inv invoice.Invoice, webURL string) sessionJSON {
	return sessionJSON{SessionID: inv.ID, Status: inv.CheckoutState(), Payment: paymentio.FromInvoice(inv, webURL)}
}
