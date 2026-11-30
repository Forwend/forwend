package profileapi

import (
	"time"

	"github.com/forwend/forwend/apps/backend/internal/auth"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/profile"
)

type createProfileBody struct {
	Kind string `json:"kind"`
	Name string `json:"name"`
}

type profileJSON struct {
	ProfileID     string            `json:"profileId"`
	Kind          string            `json:"kind"`
	Name          *string           `json:"name"`
	WalletAddress *string           `json:"walletAddress"`
	Role          string            `json:"role"`
	Permissions   []auth.Permission `json:"permissions"`
	Livemode      bool              `json:"livemode"`   // false in Developer mode
	FeesPaidBy    string            `json:"feesPaidBy"` // owner (deducted) or client (on top)
}

type meJSON struct {
	OnboardedAt *string       `json:"onboardedAt"`
	Profiles    []profileJSON `json:"profiles"`
}

type onboardingBody struct {
	Choices []string          `json:"choices"`
	Names   map[string]string `json:"names"`
}

type billingDetailsBody struct {
	Name    string `json:"name"`
	Address string `json:"address"`
	Country string `json:"country"`
	TaxID   string `json:"taxId"`
	Email   string `json:"email"`
}

type billingDetailsJSON struct {
	Name    string  `json:"name"`
	Address string  `json:"address"`
	Country string  `json:"country"`
	TaxID   *string `json:"taxId"`
	Email   string  `json:"email"`
}

func toBillingDetailsJSON(d profile.BillingDetails) billingDetailsJSON {
	return billingDetailsJSON{
		Name: d.Name, Address: d.Address, Country: d.Country, TaxID: httpio.OrNull(d.TaxID), Email: d.Email,
	}
}

type clientBody struct {
	Name      string `json:"name"`
	Email     string `json:"email"`
	Address   string `json:"address"`
	Country   string `json:"country"`
	TaxID     string `json:"taxId"`
	Reference string `json:"reference"`
	Reminders bool   `json:"reminders"`
}

type clientJSON struct {
	ClientID  string  `json:"clientId"`
	Name      string  `json:"name"`
	Email     *string `json:"email"`
	Address   *string `json:"address"`
	Country   *string `json:"country"`
	TaxID     *string `json:"taxId"`
	Reference *string `json:"reference"`
	Reminders bool    `json:"reminders"`
}

func toClientJSON(c profile.Client) clientJSON {
	return clientJSON{
		ClientID: c.ID, Name: c.Name, Email: httpio.OrNull(c.Email), Address: httpio.OrNull(c.Address),
		Country: httpio.OrNull(c.Country), TaxID: httpio.OrNull(c.TaxID), Reference: httpio.OrNull(c.Reference), Reminders: c.Reminders,
	}
}

// The client page shows when it last changed; the list doesn't.
type clientDetailJSON struct {
	clientJSON
	UpdatedAt string `json:"updatedAt"`
}

func toClientDetailJSON(c profile.Client) clientDetailJSON {
	return clientDetailJSON{toClientJSON(c), c.UpdatedAt.UTC().Format(time.RFC3339)}
}

type storeBody struct {
	Name             string      `json:"name"`
	DefaultExpiresIn int64       `json:"defaultExpiresIn"`
	AllowedOrigins   []string    `json:"allowedOrigins"`
	BrandColor       string      `json:"brandColor"`
	TokensOff        []tokenJSON `json:"tokensOff"`
}

type tokenJSON struct {
	ChainID uint64 `json:"chainId"`
	Token   string `json:"token"`
}

type savedTokenJSON struct {
	ChainID  uint64 `json:"chainId"`
	Token    string `json:"token"`
	Symbol   string `json:"symbol"`
	Decimals int    `json:"decimals"`
	On       bool   `json:"on"`
}

// The read, open to API keys, also names the network; the dashboard's save doesn't need it.
type tokenSwitchJSON struct {
	savedTokenJSON
	Network string `json:"network"`
}

func toPairs(in []tokenJSON) []profile.TokenPair {
	out := make([]profile.TokenPair, 0, len(in))
	for _, t := range in {
		out = append(out, profile.TokenPair{ChainID: t.ChainID, Token: t.Token})
	}
	return out
}

func toSavedTokenJSON(t profile.TokenSwitch) savedTokenJSON {
	return savedTokenJSON{ChainID: t.ChainID, Token: t.Token, Symbol: t.Symbol, Decimals: t.Decimals, On: t.On}
}

type storeJSON struct {
	StoreID          string      `json:"storeId"`
	Name             string      `json:"name"`
	DefaultExpiresIn int64       `json:"defaultExpiresIn"`
	AllowedOrigins   []string    `json:"allowedOrigins"`
	BrandColor       *string     `json:"brandColor"`
	LogoAt           *string     `json:"logoAt"`
	TokensOff        []tokenJSON `json:"tokensOff"`
	UpdatedAt        string      `json:"updatedAt"`
}

func toStoreJSON(s profile.Store) storeJSON {
	out := storeJSON{StoreID: s.ID, Name: s.Name, DefaultExpiresIn: s.DefaultExpiresIn,
		AllowedOrigins: s.AllowedOrigins, BrandColor: httpio.OrNull(s.BrandColor), TokensOff: []tokenJSON{},
		UpdatedAt: s.UpdatedAt.UTC().Format(time.RFC3339)}
	for _, t := range s.TokensOff {
		out.TokensOff = append(out.TokensOff, tokenJSON{ChainID: t.ChainID, Token: t.Token})
	}
	if s.LogoAt != nil {
		out.LogoAt = httpio.OrNullTime(*s.LogoAt)
	}
	return out
}

func toMeJSON(list []profile.Profile, onboardedAt *time.Time) meJSON {
	out := meJSON{Profiles: []profileJSON{}}
	if onboardedAt != nil {
		at := onboardedAt.UTC().Format(time.RFC3339)
		out.OnboardedAt = &at
	}
	for _, p := range list {
		out.Profiles = append(out.Profiles, toProfileJSON(p))
	}
	return out
}

func toProfileJSON(p profile.Profile) profileJSON {
	out := profileJSON{ProfileID: p.ID, Kind: p.Kind, Role: p.Role,
		Permissions: auth.Access{Role: auth.Role(p.Role)}.Permissions(), Livemode: p.Livemode, FeesPaidBy: p.FeesPaidBy}
	if p.Name != "" {
		out.Name = &p.Name
	}
	if p.WalletAddress != "" {
		out.WalletAddress = &p.WalletAddress
	}
	return out
}

type feesBody struct {
	FeesPaidBy string `json:"feesPaidBy"`
}

type modeBody struct {
	Livemode *bool `json:"livemode"`
}

type modeJSON struct {
	Livemode bool `json:"livemode"`
}

type notificationsBody struct {
	Email *bool `json:"email"`
}

type notificationsJSON struct {
	Email   bool    `json:"email"`
	Address *string `json:"address"` // null: no login email, or not read yet
}

func toNotificationsJSON(n profile.Notifications) notificationsJSON {
	return notificationsJSON{Email: n.Email, Address: httpio.OrNull(n.Address)}
}
