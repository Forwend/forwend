package chain

import (
	"errors"
	"net/http"
	"slices"
	"strings"

	"github.com/ethereum/go-ethereum/rpc"
)

// missing is the safe message for a block or state the endpoint doesn't have: one behind the head, or a pruned node.
const missing = "block or state not available"

func lacksData(m string) bool {
	for _, lacks := range []string{"header not found", "header for hash not found", "unknown block", "block not found", "missing trie node", "historical state",
		"state not available", "state is not available", "pruned", "archive requests require", "archive node", "requires archive"} {
		if strings.Contains(m, lacks) {
			return true
		}
	}
	return false
}

// tooManyAddresses is the safe message for a log query refused for the number of contracts it names.
const tooManyAddresses = "too many addresses"

// addressRequired is the safe message for an eth_getLogs refused because it omitted contract addresses.
const addressRequired = "address required"

func safeMessage(code int, message string) string {
	m := strings.ToLower(message)
	if strings.Contains(m, "execution reverted") {
		return "execution reverted" // a revert reason is the contract's text, whatever words it holds
	}
	if batchLimit(m) {
		return "batch too large"
	}
	if tooLarge(m) {
		return "log result size too large"
	}
	if lacksData(m) {
		return missing
	}
	if addressLimit(code, m) {
		return tooManyAddresses
	}
	if addressRequiredErr(code, m) {
		return addressRequired
	}
	if rateLimited(code, m) {
		return "rate limited"
	}
	for _, known := range []string{"already known", "already imported", "nonce too low", "replacement transaction underpriced",
		"insufficient funds", "method not found", "method not supported", "transaction underpriced"} {
		if strings.Contains(m, known) {
			return known
		}
	}
	return "RPC execution error"
}

const notJSONRPC = "answer is not JSON-RPC"

// responseFlags holds the single-pass classification of a parsed JSON-RPC response set.
type responseFlags struct {
	batchLimit      bool
	tooLarge        bool
	addressLimit    bool
	addressRequired bool
	missing         bool
	outage          string
}

func classifyResponses(answers []response, isArray, ok bool) responseFlags {
	if !ok {
		return responseFlags{outage: notJSONRPC}
	}
	var f responseFlags
	single := !isArray && len(answers) == 1
	for _, a := range answers {
		if a.Error == nil {
			continue
		}
		code, m := a.Error.Code, strings.ToLower(a.Error.Message)
		if !f.batchLimit && batchLimit(m) {
			f.batchLimit = true
		}
		if !f.missing && lacksData(m) {
			f.missing = true
		}
		if single {
			f.tooLarge = tooLarge(m)
			f.addressLimit = addressLimit(code, m)
			f.addressRequired = addressRequiredErr(code, m)
		}
		if f.outage == "" {
			if code == -32002 {
				f.outage = "resource unavailable"
			} else if rateLimited(code, m) {
				f.outage = "rate limited"
			}
		}
	}
	return f
}

// outage says why a 200 answer is the endpoint's fault, or ""; a rate limit on one call moves the whole batch.
func outage(raw []byte) string {
	answers, isArray, ok := parseResponses(raw)
	return classifyResponses(answers, isArray, ok).outage
}

// rateLimited: 429, -32005 (EIP-1474), -32007 (QuickNode) or the lowercased message; Infura's too-many-logs -32005 is tooLarge.
func rateLimited(code int, m string) bool {
	if tooLarge(m) {
		return false
	}
	return code == 429 || code == -32005 || code == -32007 ||
		strings.Contains(m, "rate limit") || strings.Contains(m, "rate exceeded") || strings.Contains(m, "too many requests")
}

// tooLarge reports a log query refused for its block range or result size; a timeout that names results is not.
func tooLarge(m string) bool {
	return strings.Contains(m, "range") || strings.Contains(m, "results") || strings.Contains(m, "response size") ||
		strings.Contains(m, "result size") || strings.Contains(m, "too large") || strings.Contains(m, "too big")
}

// addressLimit reports a log query refused for the contracts it names; a rate limit naming the IP is not one.
func addressLimit(code int, m string) bool {
	if rateLimited(code, m) || lacksData(m) {
		return false
	}
	return strings.Contains(m, "address") && !strings.Contains(m, "rate") && !tooLarge(m) &&
		(strings.Contains(m, "maximum") || strings.Contains(m, "too many") || strings.Contains(m, "limit") ||
			strings.Contains(m, "exceed"))
}

// addressRequiredErr reports an eth_getLogs refused for omitting contract addresses (e.g. PublicNode -32701).
func addressRequiredErr(code int, m string) bool {
	if rateLimited(code, m) || lacksData(m) {
		return false
	}
	return code == -32701 || (strings.Contains(m, "address") && !strings.Contains(m, "rate") && !tooLarge(m) &&
		(strings.Contains(m, "specify") || strings.Contains(m, "required") || strings.Contains(m, "requires")))
}

// batchLimit reports a refused batch size or disabled batching, such as "batch size 101 exceeds limit of 100".
func batchLimit(m string) bool {
	return strings.Contains(m, "batch") && !strings.Contains(m, "rate") && (strings.Contains(m, "not allowed") ||
		strings.Contains(m, "not supported") || strings.Contains(m, "unsupported") || strings.Contains(m, "disabled") ||
		strings.Contains(m, "too large") || strings.Contains(m, "maximum batch") || strings.Contains(m, "exceeds") ||
		strings.Contains(m, "limit"))
}

func matchRPCError(err error, httpOK func(int) bool, match func(code int, raw, lower string) bool) bool {
	var status rpc.HTTPError
	if errors.As(err, &status) {
		if httpOK != nil && !httpOK(status.StatusCode) {
			return false
		}
		answers, _, ok := parseResponses(status.Body)
		return ok && slices.ContainsFunc(answers, func(a response) bool {
			return a.Error != nil && match(a.Error.Code, a.Error.Message, strings.ToLower(a.Error.Message))
		})
	}
	var e rpc.Error
	return errors.As(err, &e) && match(e.ErrorCode(), e.Error(), strings.ToLower(e.Error()))
}

// AddressRequired reports an eth_getLogs answer refused because no contract address was given.
func AddressRequired(err error) bool {
	return matchRPCError(err, nil, func(code int, raw, m string) bool {
		return raw == addressRequired || addressRequiredErr(code, m)
	})
}

// Missing reports an answer that no endpoint has the block or state asked for (see missing), from the pool or a provider.
func Missing(err error) bool {
	var e rpc.Error
	return errors.As(err, &e) && (e.Error() == missing || lacksData(strings.ToLower(e.Error())))
}

func AddressesTooMany(err error) bool {
	return matchRPCError(err, nil, func(code int, raw, m string) bool {
		return raw == tooManyAddresses || addressLimit(code, m)
	})
}

func TooLarge(err error) bool {
	return matchRPCError(err, func(s int) bool {
		return s == http.StatusBadRequest || s == http.StatusRequestEntityTooLarge
	}, func(_ int, _, m string) bool { return tooLarge(m) })
}

func BatchTooLarge(err error) bool {
	return matchRPCError(err, func(s int) bool {
		return s == 400 || s == 403 || s == 413 || s == 500
	}, func(_ int, _, m string) bool { return batchLimit(m) })
}
