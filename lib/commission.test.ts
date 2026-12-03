import { describe, expect, it } from "vitest";
import { earning, payStatus, rateFor, remaining } from "./commission";

const svc = { chime_deposit_pct: 90, chime_redeem_pct: 95, stripe_deposit_pct: 80, stripe_redeem_pct: 85 };

describe("service commission", () => {
  it("nets Deposit % against Redeem % (owner's example)", () => {
    expect(earning(100, 50, rateFor(svc, "chime"))).toBe(42.5);
  });
  it("uses the Stripe rates for Stripe", () => {
    expect(earning(100, 0, rateFor(svc, "stripe"))).toBe(80);
  });
  it("can go below zero when redeems outweigh deposits", () => {
    expect(earning(10, 100, rateFor(svc, "chime"))).toBe(-86);
  });
});

describe("part payments", () => {
  it("keeps the rest on the same request", () => {
    expect(remaining(100, 60)).toBe(40);
    expect(payStatus(100, 0, 60)).toBe("partial");
    expect(payStatus(100, 60, 40)).toBe("paid");
  });
});
