package profileapi

import (
	"fmt"
	"net/http"

	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/profile"
)

type tokensJSON struct {
	Tokens     any  `json:"tokens"` // []tokenSwitchJSON on the read, []savedTokenJSON on the save
	CrossChain bool `json:"crossChain"`
}

func getTokens(profiles *profile.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		list, on, err := profiles.TokensWithCrossChain(r.Context(), r.PathValue("profileId"))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := make([]tokenSwitchJSON, 0, len(list))
		for _, t := range list {
			out = append(out, tokenSwitchJSON{toSavedTokenJSON(t), t.Network})
		}
		httpio.WriteJSON(w, http.StatusOK, tokensJSON{Tokens: out, CrossChain: on})
	}
}

func writeTokens(w http.ResponseWriter, r *http.Request, profiles *profile.Service, tokens any) {
	on, err := profiles.CrossChain(r.Context(), r.PathValue("profileId"))
	if err != nil {
		httpio.WriteError(w, r, err)
		return
	}
	httpio.WriteJSON(w, http.StatusOK, tokensJSON{Tokens: tokens, CrossChain: on})
}

func putTokens(profiles *profile.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		// A part left out stays as it is, so saving one never puts back another tab's change to the other.
		var body struct {
			Off        *[]tokenJSON `json:"off"`
			CrossChain *bool        `json:"crossChain"`
		}
		if err := httpio.DecodeJSON(w, r, &body); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		if body.Off == nil && body.CrossChain == nil {
			httpio.WriteError(w, r, fmt.Errorf("%w: give off, crossChain or both", profile.ErrInvalid))
			return
		}
		id := r.PathValue("profileId")
		var list []profile.TokenSwitch
		var err error
		if body.Off != nil {
			list, err = profiles.SetTokensOff(r.Context(), id, toPairs(*body.Off))
		} else {
			list, err = profiles.Tokens(r.Context(), id)
		}
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		if body.CrossChain != nil {
			if err := profiles.SetCrossChain(r.Context(), id, *body.CrossChain); err != nil {
				httpio.WriteError(w, r, err)
				return
			}
		}
		out := make([]savedTokenJSON, 0, len(list))
		for _, t := range list {
			out = append(out, toSavedTokenJSON(t))
		}
		writeTokens(w, r, profiles, out)
	}
}
