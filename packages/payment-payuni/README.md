# `@paid-tw/payment-payuni`

PAYUNi 統一金流 adapter for [`@paid-tw/payment`](../payment).

Implements **createPayment** (整合式支付頁 UPP form, card only), **getPayment** (trade query), **verifyPaymentNotify** (NotifyURL), **refundPayment** (`trade/close` CloseType=2) and **cancelAuthorization** (`trade/cancel`).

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

## verifyPaymentNotify — NotifyURL

```ts
// body: the raw form body, URLSearchParams, or a parsed object
const notify = payuni.verifyPaymentNotify(body);
if (notify.success) {
  // decrypted Status is SUCCESS and TradeStatus is 1: notify.merTradeNo / tradeNo / amount
}
// answer HTTP 200
```

`HashInfo` is checked before decrypting; a bad or missing one rejects with
`AUTH`, a `MerID` that does not match the provider's rejects with
`VALIDATION`. `verifyPayuniPaymentNotify(body, { hashKey, hashIv, merchantId })`
does the same without a provider.

Seen on the sandbox: the notify arrives about 1.5 s after the buyer returns,
declined cards are notified too, and a notify answered with a non-200 status
was not re-sent within the next 18 minutes. Do not rely on retries; query the
order with `getPayment` when a notify is missing.

## refundPayment / cancelAuthorization — card trades

Both are keyed by PAYUNi's `TradeNo` (UNi 序號) and accept only a verified
reply whose decrypted `Status` is `SUCCESS`.

```ts
// captured (CloseStatus 2): 退款
await payuni.refundPayment({ orderId: "ORDER-123", tradeNo, amount: 100 });
// not captured yet (CloseStatus 9, or 3 after a cancelled capture): 取消授權
await payuni.cancelAuthorization({ tradeNo });
```

Which one applies depends on the trade's capture state, which `getPayment`
returns in `raw`:

```ts
const trade = await payuni.getPayment({ tradeNo });
const { CloseStatus, RefundStatus, RemainAmt } = trade.raw as Record<string, string>;
// CloseStatus "2" captured → refundPayment
// CloseStatus "9" not captured, "3" capture cancelled → cancelAuthorization
// CloseStatus "1" capture requested, "7" processing → wait, try again later
// RefundStatus "1" / "2" / "8" with RemainAmt "0" → already refunded, do not send again
```

Errors: a decrypted error `Status` rejects with `PROVIDER` (`rawCode` kept).
`UNKNOWN` means the request may have reached PAYUNi but the reply could not be
verified (unsigned, bad `HashInfo`, not decryptable, no `Status`, not JSON) —
like `NETWORK`, query the trade before sending again.

The status codes above follow the PAYUNi docs. Seen on the sandbox: card
payments are captured at once (`CloseStatus=2`), and a `trade/close`
CloseType=2 request with these fields on such a trade was accepted (處理成功); a query right after
showed `RefundStatus=2`, `RefundAmt` = the amount and `RemainAmt=0`.
`cancelAuthorization` was not exercised there, since sandbox trades are already
captured.
