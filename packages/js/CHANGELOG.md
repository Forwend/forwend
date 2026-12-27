# Changelog

## Unreleased

- `linkUrl` takes an address the owner chose for a payment link, such as `spring-sale`.
- The README says a checkout is in live mode on mainnets or test mode on testnets, by its key.
- The README says an event's `invoiceId` is the checkout session's `payment.paymentId`.

## 0.1.1 (2026-11-08)

- `baseUrl` must be https, or http on localhost: over plain http the checkout and its address could be swapped.
- The README says where the pay token comes from and when to set `theme`.

## 0.1.0 (2026-10-31)

- First release: the hosted pay link and the embedded checkout, full or as the pay panel (R-168, R-169).
