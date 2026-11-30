package priceapi

type pricesJSON struct {
	Prices []tokenPriceJSON `json:"prices"`
}

type tokenPriceJSON struct {
	ChainID uint64  `json:"chainId"`
	Token   string  `json:"token"`
	USD     *string `json:"usd"`
}
