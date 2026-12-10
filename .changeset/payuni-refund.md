---
"@paid-tw/payment-payuni": minor
---

feat(payuni): `refundPayment` (`trade/close` CloseType=2) and `cancelAuthorization` (`trade/cancel`)

- `refundPayment({ orderId, tradeNo, amount })` posts `trade/close` (Version 1.0)
  with `CloseType=2` and `TradeAmt`; `cancelAuthorization({ tradeNo })` posts
  `trade/cancel`. Both are keyed by PAYUNi's `TradeNo`, and `REFUND_PAYMENT` is now
  declared.
- Only a verified reply (`HashInfo` + AES-GCM) whose decrypted `Status` is
  `SUCCESS` resolves. A decrypted error `Status` rejects with `PROVIDER`; a reply
  that cannot be verified (unsigned, bad `HashInfo`, not decryptable, no `Status`,
  not JSON) rejects with `UNKNOWN`, since the request may already have been
  accepted.
- The adapter does not pick between the two: the README shows how to read
  `CloseStatus` / `RefundStatus` from `getPayment().raw` and choose.
