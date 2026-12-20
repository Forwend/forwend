package chain

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/ethereum/go-ethereum/rpc"
)

// missing is the safe message for a block or state the endpoint doesn't have: one behind the head, or a pruned node.
const missing = "block or state not available"

func lacksData(m string) bool {
	for _, lacks := range []string{"header not found", "unknown block", "block not found", "missing trie node", "historical state",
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
	for _, known := range []string{"execution reverted", "already known", "already imported", "nonce too low", "replacement transaction underpriced",
		"insufficient funds", "method not found", "method not supported", "transaction underpriced"} {
		if strings.Contains(m, known) {
			return known
		}
	}
	return "RPC execution error"
}

const notJSONRPC = "answer is not JSON-RPC"

// outage says why a 200 answer is the endpoint's fault, or ""; a rate limit on one call moves the whole batch.
func outage(raw []byte) string {
	answers, _, ok := parseResponses(raw)
	return outageFrom(answers, ok)
}

func outageFrom(answers []response, ok bool) string {
	if !ok {
		return notJSONRPC
	}
	for _, a := range answers {
		if a.Error != nil && a.Error.Code == -32002 {
			return "resource unavailable"
		}
		if a.Error != nil && rateLimited(a.Error.Code, a.Error.Message) {
			return "rate limited"
		}
	}
	return ""
}

func responsesBatchLimit(answers []response) bool {
	for _, a := range answers {
		if a.Error != nil && batchLimit(strings.ToLower(a.Error.Message)) {
			return true
		}
	}
	return false
}

func responsesTooLarge(answers []response, isArray bool) bool {
	return !isArray && len(answers) == 1 && answers[0].Error != nil && tooLarge(strings.ToLower(answers[0].Error.Message))
}

func responsesAddressLimit(answers []response, isArray bool) bool {
	return !isArray && len(answers) == 1 && answers[0].Error != nil &&
		addressLimit(answers[0].Error.Code, strings.ToLower(answers[0].Error.Message))
}

func responsesAddressRequired(answers []response, isArray bool) bool {
	return !isArray && len(answers) == 1 && answers[0].Error != nil &&
		addressRequiredErr(answers[0].Error.Code, strings.ToLower(answers[0].Error.Message))
}

func responsesMissing(answers []response) bool {
	for _, a := range answers {
		if a.Error != nil && lacksData(strings.ToLower(a.Error.Message)) {
			return true
		}
	}
	return false
}

// rateLimited: 429, -32005 (EIP-1474), -32007 (QuickNode) or the message; Infura's too-many-logs -32005 is tooLarge.
func rateLimited(code int, message string) bool {
	m := strings.ToLower(message)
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

// AddressRequired reports an eth_getLogs answer refused because no contract address was given.
func AddressRequired(err error) bool {
	var status rpc.HTTPError
	if errors.As(err, &status) {
		var answer struct {
			Error *struct {
				Code    int
				Message string
			}
		}
		return json.Unmarshal(status.Body, &answer) == nil && answer.Error != nil &&
			addressRequiredErr(answer.Error.Code, strings.ToLower(answer.Error.Message))
	}
	var e rpc.Error
	return errors.As(err, &e) && (e.Error() == addressRequired || addressRequiredErr(e.ErrorCode(), strings.ToLower(e.Error())))
}

// Missing reports an answer that no endpoint has the block or state asked for (see missing), from the pool or a provider.
func Missing(err error) bool {
	var e rpc.Error
	return errors.As(err, &e) && (e.Error() == missing || lacksData(strings.ToLower(e.Error())))
}

func AddressesTooMany(err error) bool {
	var status rpc.HTTPError
	if errors.As(err, &status) {
		var answer struct {
			Error *struct {
				Code    int
				Message string
			}
		}
		return json.Unmarshal(status.Body, &answer) == nil && answer.Error != nil &&
			(answer.Error.Message == tooManyAddresses || addressLimit(answer.Error.Code, strings.ToLower(answer.Error.Message)))
	}
	var e rpc.Error
	return errors.As(err, &e) && (e.Error() == tooManyAddresses || addressLimit(e.ErrorCode(), strings.ToLower(e.Error())))
}

// batchLimit reports a refused batch size or disabled batching, such as "batch size 101 exceeds limit of 100".
func batchLimit(m string) bool {
	return strings.Contains(m, "batch") && !strings.Contains(m, "rate") && (strings.Contains(m, "not allowed") ||
		strings.Contains(m, "not supported") || strings.Contains(m, "unsupported") || strings.Contains(m, "disabled") ||
		strings.Contains(m, "too large") || strings.Contains(m, "maximum batch") || strings.Contains(m, "exceeds") ||
		strings.Contains(m, "limit"))
}

func TooLarge(err error) bool {
	var status rpc.HTTPError
	if errors.As(err, &status) && (status.StatusCode == http.StatusBadRequest || status.StatusCode == http.StatusRequestEntityTooLarge) {
		var answer struct{ Error *struct{ Message string } }
		return json.Unmarshal(status.Body, &answer) == nil && answer.Error != nil && tooLarge(strings.ToLower(answer.Error.Message))
	}
	var e rpc.Error
	return errors.As(err, &e) && tooLarge(strings.ToLower(e.Error()))
}

func BatchTooLarge(err error) bool {
	limited := func(message string) bool { return batchLimit(strings.ToLower(message)) }
	var rpcErr rpc.Error
	if errors.As(err, &rpcErr) {
		return limited(rpcErr.Error())
	}
	var status rpc.HTTPError
	if !errors.As(err, &status) || (status.StatusCode != 400 && status.StatusCode != 403 && status.StatusCode != 413 && status.StatusCode != 500) {
		return false
	}
	type answer struct{ Error *struct{ Message string } }
	var answers []answer
	if json.Unmarshal(status.Body, &answers) != nil {
		var one answer
		if json.Unmarshal(status.Body, &one) != nil {
			return false
		}
		answers = []answer{one}
	}
	for _, a := range answers {
		if a.Error != nil && limited(a.Error.Message) {
			return true
		}
	}
	return false
}
