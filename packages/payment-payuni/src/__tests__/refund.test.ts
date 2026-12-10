import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { isPaymentError, PaymentError } from "@paid-tw/payment";
import {
  BASE,
  MERCHANT,
  parseRequest,
  payError,
  server,
  signedEnvelope,
  testProvider,
} from "./server.js";

const CLOSE_URL = `${BASE}/api/trade/close`;
const CANCEL_URL = `${BASE}/api/trade/cancel`;

/** Decrypted reply to an accepted refund; the sandbox answered 處理成功. */
const CLOSE_OK = "Status=SUCCESS&Message=處理成功";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const fail = (p: Promise<unknown>) =>
  p.then(
    () => {
      throw new Error("expected a PaymentError");
    },
    (e: unknown) => e as PaymentError,
  );

describe("PAYUNi refundPayment — trade/close CloseType=2", () => {
  it("sends Version 1.0 with TradeNo, CloseType 2 and the amount", async () => {
    let captured: ReturnType<typeof parseRequest> | undefined;
    server.use(
      http.post(CLOSE_URL, async ({ request }) => {
        captured = parseRequest(await request.text());
        return HttpResponse.json(signedEnvelope("SUCCESS", CLOSE_OK));
      }),
    );

    const result = await testProvider().refundPayment({
      orderId: "ORDER-123",
      tradeNo: "UNI20260630000001",
      amount: 100,
    });

    expect(captured?.merId).toBe(MERCHANT);
    expect(captured?.version).toBe("1.0");
    expect(captured?.params).toMatchObject({
      MerID: MERCHANT,
      TradeNo: "UNI20260630000001",
      CloseType: "2",
      TradeAmt: "100",
    });
    expect(captured?.params.Timestamp).toMatch(/^\d+$/);
    expect(result).toMatchObject({
      tradeNo: "UNI20260630000001",
      status: "SUCCESS",
      message: "處理成功",
    });
  });

  it("maps a decrypted error Status to PROVIDER with the raw code", async () => {
    server.use(
      http.post(CLOSE_URL, () =>
        HttpResponse.json(signedEnvelope("ERR01", "Status=ERR01&Message=rejected")),
      ),
    );
    const err = await fail(
      testProvider().refundPayment({ orderId: "o", tradeNo: "UNI1", amount: 100 }),
    );
    expect(isPaymentError(err)).toBe(true);
    expect(err.code).toBe("PROVIDER");
    expect(err.rawCode).toBe("ERR01");
  });

  it("does not report success from an unsigned outer SUCCESS (UNKNOWN)", async () => {
    server.use(http.post(CLOSE_URL, () => HttpResponse.json({ Status: "SUCCESS" })));
    const err = await fail(
      testProvider().refundPayment({ orderId: "o", tradeNo: "UNI1", amount: 100 }),
    );
    expect(err.code).toBe("UNKNOWN");
  });

  it("treats a reply it cannot verify as UNKNOWN, not as a rejection", async () => {
    server.use(
      http.post(CLOSE_URL, () =>
        HttpResponse.json({ ...signedEnvelope("SUCCESS", CLOSE_OK), HashInfo: "0".repeat(64) }),
      ),
    );
    const err = await fail(
      testProvider().refundPayment({ orderId: "o", tradeNo: "UNI1", amount: 100 }),
    );
    expect(err.code).toBe("UNKNOWN");
  });

  it("treats a verified payload without Status as UNKNOWN", async () => {
    server.use(
      http.post(CLOSE_URL, () => HttpResponse.json(signedEnvelope("SUCCESS", "Message=x"))),
    );
    const err = await fail(
      testProvider().refundPayment({ orderId: "o", tradeNo: "UNI1", amount: 100 }),
    );
    expect(err.code).toBe("UNKNOWN");
  });

  it("treats a non-JSON reply as UNKNOWN", async () => {
    server.use(http.post(CLOSE_URL, () => new HttpResponse("<html>", { status: 200 })));
    const err = await fail(
      testProvider().refundPayment({ orderId: "o", tradeNo: "UNI1", amount: 100 }),
    );
    expect(err.code).toBe("UNKNOWN");
  });

  it("keeps an unsigned error Status as PROVIDER with the raw code", async () => {
    server.use(http.post(CLOSE_URL, () => HttpResponse.json(payError("ERR02", "bad"))));
    const err = await fail(
      testProvider().refundPayment({ orderId: "o", tradeNo: "UNI1", amount: 100 }),
    );
    expect(err.code).toBe("PROVIDER");
    expect(err.rawCode).toBe("ERR02");
  });

  it("wraps HTTP and transport failures", async () => {
    server.use(http.post(CLOSE_URL, () => new HttpResponse("oops", { status: 502 })));
    const http502 = await fail(
      testProvider().refundPayment({ orderId: "o", tradeNo: "UNI1", amount: 100 }),
    );
    expect(http502.code).toBe("PROVIDER");
    expect(http502.rawCode).toBe("502");

    server.use(http.post(CLOSE_URL, () => HttpResponse.error()));
    const network = await fail(
      testProvider().refundPayment({ orderId: "o", tradeNo: "UNI1", amount: 100 }),
    );
    expect(network.code).toBe("NETWORK");
  });

  it.each([
    { tradeNo: "", amount: 100 },
    { tradeNo: "UNI1", amount: 0 },
    { tradeNo: "UNI1", amount: 10.5 },
  ])("rejects %o before sending (VALIDATION)", async ({ tradeNo, amount }) => {
    const err = await fail(testProvider().refundPayment({ orderId: "o", tradeNo, amount }));
    expect(err.code).toBe("VALIDATION");
  });
});

describe("PAYUNi cancelAuthorization — trade/cancel", () => {
  it("sends Version 1.0 with TradeNo only", async () => {
    let captured: ReturnType<typeof parseRequest> | undefined;
    server.use(
      http.post(CANCEL_URL, async ({ request }) => {
        captured = parseRequest(await request.text());
        return HttpResponse.json(signedEnvelope("SUCCESS", "Status=SUCCESS&Message=ok"));
      }),
    );

    const result = await testProvider().cancelAuthorization({ tradeNo: "UNI1" });

    expect(captured?.version).toBe("1.0");
    expect(Object.keys(captured?.params ?? {}).sort()).toEqual(["MerID", "Timestamp", "TradeNo"]);
    expect(result.status).toBe("SUCCESS");
  });

  it("rejects without a tradeNo", async () => {
    const err = await fail(testProvider().cancelAuthorization({ tradeNo: "" }));
    expect(err.code).toBe("VALIDATION");
  });
});
