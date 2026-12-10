---
"@paid-tw/payment-payuni": minor
---

feat(payuni): `createPayment` builds the 整合式支付頁 (UPP) form

- `createPayment` returns `{ mode: "redirect", action: <origin>/api/upp, method: "POST", params }`
  with the four outer fields (`MerID`, `Version` 2.0, `EncryptInfo`, `HashInfo`). It
  does not contact PAYUNi; the buyer's browser posts the form.
- `method: "card"` maps to `Credit=1`; other methods reject with `UNSUPPORTED` until
  their UPP flags are mapped. Typed options for `UsrMail`, `UsrMailFix`,
  `TradeLExpireSec` (60–600) and `Lang`; anything else goes through `params`, which
  refuses names the adapter sets.
- Validates `MerTradeNo` (1–25 of `[A-Za-z0-9_-]`), integer TWD amount and currency
  before building anything.
- The cipher helpers move to `crypto.ts` and are exported (`payuniEncrypt`,
  `payuniDecrypt`, `payuniHashInfo`, `verifyPayuniHashInfo`, `payuniEnvelope`),
  pinned to the encrypt/decrypt/hash sample in the PAYUNi docs. `payuniDecrypt`
  now refuses a GCM tag that is not 16 bytes (Node accepts truncated tags).
- `createPayuniProvider` returns `PayuniProvider` (still a `PaymentProvider`).
