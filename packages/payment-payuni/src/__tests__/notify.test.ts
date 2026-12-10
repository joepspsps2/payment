import { describe, expect, it } from "vitest";
import { isPaymentError, PaymentError } from "@paid-tw/payment";
import { verifyPayuniPaymentNotify } from "../notify.js";
import { IV, KEY, MERCHANT, payuniEncrypt, payuniHashInfo, testProvider } from "./server.js";
import { NOTIFY_CARD_FAILED, NOTIFY_CARD_PAID } from "./fixtures.js";

/** A NotifyURL form body as PAYUNi posts it: outer fields + encrypted payload. */
function notifyBody(payload: string, opts: { key?: string; merId?: string } = {}) {
  const encryptInfo = payuniEncrypt(payload, opts.key ?? KEY, IV);
  return new URLSearchParams({
    Status: "SUCCESS",
    MerID: opts.merId ?? MERCHANT,
    Version: "2.0",
    EncryptInfo: encryptInfo,
    HashInfo: payuniHashInfo(encryptInfo, opts.key ?? KEY, IV),
  }).toString();
}

const creds = { hashKey: KEY, hashIv: IV, merchantId: MERCHANT };
const fail = (fn: () => unknown) => {
  try {
    fn();
  } catch (err) {
    return err as PaymentError;
  }
  throw new Error("expected a PaymentError");
};

describe("PAYUNi notify — paid and failed payments", () => {
  it("verifies and normalizes a paid card notify", () => {
    const n = verifyPayuniPaymentNotify(notifyBody(NOTIFY_CARD_PAID), creds);

    expect(n.success).toBe(true);
    expect(n.status).toBe("SUCCESS");
    expect(n.tradeStatus).toBe("paid");
    expect(n.merchantId).toBe(MERCHANT);
    expect(n.merTradeNo).toBe("ORDER-123");
    expect(n.tradeNo).toBe("UNI20260630000001");
    expect(n.amount).toBe(100);
    expect(n.method).toBe("card");
    expect(n.paidAt).toBe("2026-06-30 12:00:00");
    expect(n.card).toEqual({
      card6No: "400022",
      card4No: "1234",
      authCode: "123456",
      cardBank: undefined,
    });
    expect(n.raw.decrypted.TradeStatus).toBe("1");
  });

  it("reports a failed card payment (TradeStatus 3) as not successful", () => {
    const n = verifyPayuniPaymentNotify(notifyBody(NOTIFY_CARD_FAILED), creds);

    expect(n.success).toBe(false);
    expect(n.tradeStatus).toBe("canceled");
    expect(n.paidAt).toBeUndefined();
  });

  it("is not successful when the decrypted Status is not SUCCESS, whatever the outer says", () => {
    const payload = NOTIFY_CARD_PAID.replace("Status=SUCCESS", "Status=SOME_ERROR");
    const n = verifyPayuniPaymentNotify(notifyBody(payload), creds);

    expect(n.success).toBe(false);
    expect(n.status).toBe("SOME_ERROR");
  });

  it("prefers PaymentDay for paidAt when present", () => {
    const payload = `${NOTIFY_CARD_PAID}&PaymentDay=2026-06-30 12:00:05`;
    expect(verifyPayuniPaymentNotify(notifyBody(payload), creds).paidAt).toBe(
      "2026-06-30 12:00:05",
    );
  });

  it("accepts a parsed object, URLSearchParams, or the raw string", () => {
    const body = notifyBody(NOTIFY_CARD_PAID);
    const params = new URLSearchParams(body);
    const asObject = Object.fromEntries(params.entries());
    const asArrays = Object.fromEntries([...params.entries()].map(([k, v]) => [k, [v]]));

    for (const input of [body, params, asObject, asArrays]) {
      expect(verifyPayuniPaymentNotify(input, creds).merTradeNo).toBe("ORDER-123");
    }
  });

  it("is wired to the provider's credentials", () => {
    const n = testProvider().verifyPaymentNotify(notifyBody(NOTIFY_CARD_PAID));
    expect(n.success).toBe(true);
  });
});

describe("PAYUNi notify — rejects what it cannot authenticate", () => {
  it("rejects a HashInfo that does not match (AUTH)", () => {
    const params = new URLSearchParams(notifyBody(NOTIFY_CARD_PAID));
    params.set("HashInfo", "0".repeat(64));
    const err = fail(() => verifyPayuniPaymentNotify(params, creds));
    expect(isPaymentError(err)).toBe(true);
    expect(err.code).toBe("AUTH");
  });

  it("rejects a body without EncryptInfo or HashInfo (AUTH)", () => {
    const params = new URLSearchParams(notifyBody(NOTIFY_CARD_PAID));
    params.delete("HashInfo");
    expect(fail(() => verifyPayuniPaymentNotify(params, creds)).code).toBe("AUTH");
    expect(fail(() => verifyPayuniPaymentNotify("MerID=TESTMER01", creds)).code).toBe("AUTH");
  });

  it("rejects a payload sealed with another key even if HashInfo is recomputed (AUTH)", () => {
    const encryptInfo = payuniEncrypt(NOTIFY_CARD_PAID, "x".repeat(32), IV);
    const body = new URLSearchParams({
      MerID: MERCHANT,
      Version: "2.0",
      EncryptInfo: encryptInfo,
      HashInfo: payuniHashInfo(encryptInfo, KEY, IV),
    });
    expect(fail(() => verifyPayuniPaymentNotify(body, creds)).code).toBe("AUTH");
  });

  it("rejects a notify for another merchant (VALIDATION)", () => {
    const payload = NOTIFY_CARD_PAID.replace(`MerID=${MERCHANT}`, "MerID=OTHERMER");
    const err = fail(() =>
      verifyPayuniPaymentNotify(notifyBody(payload, { merId: "OTHERMER" }), creds),
    );
    expect(err.code).toBe("VALIDATION");
  });

  it("rejects outer and inner MerID that disagree (VALIDATION)", () => {
    const err = fail(() =>
      verifyPayuniPaymentNotify(notifyBody(NOTIFY_CARD_PAID, { merId: "OTHERMER" }), {
        hashKey: KEY,
        hashIv: IV,
      }),
    );
    expect(err.code).toBe("VALIDATION");
  });

  it("rejects a payload without MerTradeNo (VALIDATION)", () => {
    const payload = NOTIFY_CARD_PAID.replace("MerTradeNo=ORDER-123&", "");
    expect(fail(() => verifyPayuniPaymentNotify(notifyBody(payload), creds)).code).toBe(
      "VALIDATION",
    );
  });

  it("rejects missing credentials (AUTH)", () => {
    const err = fail(() =>
      verifyPayuniPaymentNotify(notifyBody(NOTIFY_CARD_PAID), { hashKey: "", hashIv: IV }),
    );
    expect(err.code).toBe("AUTH");
  });
});
