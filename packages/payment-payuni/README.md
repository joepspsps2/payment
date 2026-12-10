# `@paid-tw/payment-payuni`

PAYUNi 統一金流 adapter for [`@paid-tw/payment`](../payment).

Implements **createPayment** (整合式支付頁 UPP form, card only) and **getPayment** (trade query). refund declares `UNSUPPORTED`.

```ts
import { createPayuniProvider } from "@paid-tw/payment-payuni";

const payuni = createPayuniProvider({
  merchantId: process.env.PAYUNI_MERCHANT_ID!,
  hashKey: process.env.PAYUNI_HASH_KEY!,
  hashIv: process.env.PAYUNI_HASH_IV!,
  sandbox: true,
});

const data = await payuni.getPayment({ merTradeNo: "ORDER-123" });
```

## createPayment — UPP form

`createPayment` returns a signed form for `/api/upp` and sends nothing to
PAYUNi. Auto-submit it from the buyer's browser; PAYUNi hosts the card page.

```ts
const form = await payuni.createPayment({
  orderId: "ORDER-123", // MerTradeNo: 1–25 of [A-Za-z0-9_-]
  amount: 100, // positive integer, TWD
  currency: "TWD",
  method: "card", // Credit=1; other methods reject with UNSUPPORTED for now
  itemDesc: "Test item",
  notifyUrl: "https://shop.example.com/payuni/notify",
  returnUrl: "https://shop.example.com/payuni/return",
  email: "buyer@example.com",
  emailLocked: true, // UsrMailFix=1
  tradeLimit: 600, // TradeLExpireSec, 60–600
});
// form = { mode: "redirect", action: ".../api/upp", method: "POST",
//          params: { MerID, Version: "2.0", EncryptInfo, HashInfo } }
```

Other UPP fields go through `params` (merged before encryption; names the
adapter sets are rejected). Seen on the sandbox:

- With `Credit=1` the page offers card only; without a payment-method flag it
  falls back to the shop's back-office defaults.
- Sandbox card payments come back already captured (`CloseStatus=2`).
- Re-sending the same `MerTradeNo` within about 10 minutes does not open a new
  page: the browser goes straight back to `ReturnURL` and no notify is sent.
- The ReturnURL post is a browser redirect, not proof of payment: confirm with
  the NotifyURL notify or `getPayment`.

`getPayment` trusts only the encrypted payload: `HashInfo` is checked before
decrypting, and the decrypted `Status` decides the result. `NOT_FOUND`
(`QUERY03001`) is reported only when the signed payload says so; a bare,
unsigned `QUERY03001` rejects with `PROVIDER`, since the order may exist.
