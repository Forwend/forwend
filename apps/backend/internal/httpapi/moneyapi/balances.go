package moneyapi

import (
	"net/http"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/activity"
	"github.com/forwend/forwend/apps/backend/internal/balance"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
)

func getBalances(balances *balance.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		b, err := balances.Of(r.Context(), r.PathValue("profileId"))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := balancesJSON{Tokens: []tokenBalanceJSON{}}
		for _, t := range b.Tokens {
			j := tokenBalanceJSON{tokenJSON: toTokenJSON(t.Asset), Sendable: t.Sendable, Pending: t.Pending.String(),
				Settling: t.Settling.String(), Confirming: t.Confirming.String(), Partial: t.Partial.String(),
				Held: t.Held.String()}
			if t.Wallet != nil {
				wallet := t.Wallet.String()
				j.Wallet = &wallet
			}
			out.Tokens = append(out.Tokens, j)
		}
		httpio.WriteJSON(w, http.StatusOK, out)
	}
}

func getBalanceHistory(balances *balance.Service, activities *activity.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		days, err := httpio.IntQuery(r, "days", balance.DefaultDays)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		h, err := balances.History(r.Context(), r.PathValue("profileId"), days, time.Now())
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		in, more, err := activities.IncomingSince(r.Context(), r.PathValue("profileId"), h.Start)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := balanceHistoryJSON{Points: []historyPointJSON{}, Tokens: []tokenHistoryJSON{}, TransfersIn: in,
			TransfersInMore: more}
		for _, p := range h.Points {
			out.Points = append(out.Points, historyPointJSON{At: p.At.Format(time.RFC3339)})
		}
		for _, t := range h.Tokens {
			out.Tokens = append(out.Tokens, tokenHistoryJSON{ChainID: t.ChainID, Token: t.Token, Decimals: t.Decimals,
				Balances: baseUnits(t.Balances), Received: baseUnits(t.Received), Sent: baseUnits(t.Sent)})
		}
		httpio.WriteJSON(w, http.StatusOK, out)
	}
}
