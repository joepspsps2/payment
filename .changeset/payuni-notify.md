---
"@paid-tw/payment-payuni": minor
---

feat(payuni): verify the UPP NotifyURL payment notify

- `verifyPayuniPaymentNotify(body, { hashKey, hashIv, merchantId })` and
  `provider.verifyPaymentNotify(body)`: `HashInfo` is compared (constant time)
  before decrypting, then AES-GCM decrypt, then `MerID` / `MerTradeNo` checks.
  Bad or missing `HashInfo`, or a payload that does not decrypt, rejects with
  `AUTH`; a missing or mismatched `MerID` / `MerTradeNo` with `VALIDATION`.
- Returns `success` (decrypted `Status` is `SUCCESS` and `TradeStatus` is `1`),
  the decrypted `status` verbatim, normalized `tradeStatus` / `method`, amount,
  `paidAt`, card extras and the raw envelope + payload. The unsigned outer
  `Status` is ignored.
- Accepts the raw body string, `URLSearchParams` or a parsed object.
- `mapPayuniTradeStatus` / `mapPayuniPaymentType` move to `notify.ts` and are
  exported; `getPayment` uses the same mapping.
- README: sandbox notes on delivery (about 1.5 s after return, declined cards
  notified too, no re-send seen within 18 minutes after a non-200 answer).
