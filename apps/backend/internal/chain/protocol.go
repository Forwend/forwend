package chain

import (
	"bytes"
	"encoding/json"
	"errors"

	"github.com/ethereum/go-ethereum/common/hexutil"
)

// request is the parsed metadata of one HTTP request, extracted once in pool.do.
type request struct {
	calls     int
	batch     bool
	blocks    uint64
	addresses int               // contracts a single eth_getLogs names
	broadcast bool              // it sends a signed transaction
	cost      int               // weighted budget units
	ids       []json.RawMessage // call IDs for response envelope validation
}

// Only stateless reads and already-signed transactions can cross provider boundaries safely.
func parseRequest(body []byte) (request, error) {
	type call struct {
		ID     json.RawMessage
		Method string
		Params []json.RawMessage
	}
	trimmed := bytes.TrimSpace(body)
	batch := len(trimmed) > 0 && trimmed[0] == '['
	var calls []call
	if batch {
		if json.Unmarshal(trimmed, &calls) != nil {
			return request{}, errors.New("invalid RPC request")
		}
	} else {
		var one call
		if len(trimmed) == 0 || json.Unmarshal(trimmed, &one) != nil {
			return request{}, errors.New("invalid RPC request")
		}
		calls = []call{one}
	}
	if len(calls) == 0 {
		return request{}, errors.New("empty RPC batch")
	}
	ids := make([]json.RawMessage, len(calls))
	r := request{calls: len(calls), batch: batch, ids: ids}
	cost := 0
	for i, c := range calls {
		switch c.Method {
		case "eth_chainId", "eth_blockNumber", "eth_getBlockByNumber", "eth_getBlockByHash", "eth_getBlockReceipts",
			"eth_getLogs", "eth_getBalance", "eth_getCode", "eth_call", "eth_getTransactionCount", "eth_getTransactionByHash",
			"eth_getTransactionReceipt", "eth_estimateGas", "eth_gasPrice", "eth_maxPriorityFeePerGas", "eth_feeHistory", "eth_sendRawTransaction":
		default:
			return request{}, errors.New("RPC method is not permitted")
		}
		ids[i] = c.ID
		cost += methodCost(c.Method)
		r.broadcast = r.broadcast || c.Method == "eth_sendRawTransaction"
	}
	r.cost = max(cost, 5)
	if len(calls) == 1 && calls[0].Method == "eth_getLogs" && len(calls[0].Params) == 1 {
		var filter struct {
			FromBlock, ToBlock hexutil.Uint64
			Address            json.RawMessage
		}
		if json.Unmarshal(calls[0].Params[0], &filter) == nil && filter.ToBlock >= filter.FromBlock {
			r.blocks = uint64(filter.ToBlock-filter.FromBlock) + 1
		}
		var addresses []string
		var single string
		if json.Unmarshal(filter.Address, &addresses) == nil {
			r.addresses = len(addresses)
		} else if json.Unmarshal(filter.Address, &single) == nil && single != "" {
			r.addresses = 1
		}
	}
	return r, nil
}

type response struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  json.RawMessage `json:"result,omitempty"`
	Error   *responseError  `json:"error,omitempty"`
}

type responseError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

// parseResponses decodes raw once into JSON-RPC response objects without failing-first on single vs batch.
func parseResponses(raw []byte) ([]response, bool, bool) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 {
		return nil, false, false
	}
	if trimmed[0] == '[' {
		var answers []response
		if json.Unmarshal(trimmed, &answers) != nil {
			return nil, true, false
		}
		return answers, true, true
	}
	if trimmed[0] != '{' {
		return nil, false, false
	}
	var one response
	if json.Unmarshal(trimmed, &one) != nil {
		return nil, false, false
	}
	return []response{one}, false, true
}

// validateResponses verifies the JSON-RPC 2.0 envelope and IDs against r. When every call succeeded it returns raw
// verbatim without re-marshaling; when any call errored it sanitizes all error objects and strips untrusted fields.
func validateResponses(raw []byte, answers []response, isArray bool, r request) ([]byte, bool, bool, error) {
	// Whole-batch size errors are handled before envelope validation in pool.post.
	if isArray != r.batch || len(answers) != len(r.ids) {
		return nil, false, false, errors.New("invalid response")
	}
	if len(r.ids) == 1 {
		a := &answers[0]
		if a.JSONRPC != "2.0" || !bytes.Equal(a.ID, r.ids[0]) || (a.Error == nil) == (len(a.Result) == 0) {
			return nil, false, false, errors.New("invalid response envelope")
		}
		if a.Error == nil {
			return raw, false, false, nil
		}
		a.Error.Message = safeMessage(a.Error.Code, a.Error.Message)
		hasMissing := a.Error.Message == missing
		hasTooLarge := a.Error.Message == "log result size too large"
		var safe []byte
		var err error
		if r.batch {
			safe, err = json.Marshal(answers)
		} else {
			safe, err = json.Marshal(answers[0])
		}
		return safe, hasMissing, hasTooLarge, err
	}
	ids := make(map[string]bool, len(r.ids))
	for _, id := range r.ids {
		ids[string(id)] = true
	}
	hasError, hasMissing, hasTooLarge := false, false, false
	for i := range answers {
		a := &answers[i]
		if a.JSONRPC != "2.0" || !ids[string(a.ID)] || (a.Error == nil) == (len(a.Result) == 0) {
			return nil, false, false, errors.New("invalid response envelope")
		}
		delete(ids, string(a.ID))
		if a.Error != nil {
			hasError = true
			a.Error.Message = safeMessage(a.Error.Code, a.Error.Message)
			if a.Error.Message == missing {
				hasMissing = true
			} else if a.Error.Message == "log result size too large" {
				hasTooLarge = true
			}
		}
	}
	if !hasError {
		return raw, false, false, nil
	}
	safe, err := json.Marshal(answers)
	return safe, hasMissing, hasTooLarge, err
}
