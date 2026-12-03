import { describe, expect, it } from "vitest";
import { allowedMethods, allowedViews, resolveView } from "./method";
import { entryKey } from "./dedupe";

describe("Chime / Stripe access", () => {
  it("gives admins both methods and the All view", () => {
    const admin = { role: "admin", methods: ["chime"] };
    expect(allowedMethods(admin)).toEqual(["chime", "stripe"]);
    expect(allowedViews(admin)).toEqual(["chime", "stripe", "all"]);
  });

  it("defaults managers to Chime until the admin sets access", () => {
    expect(allowedMethods({ role: "manager" })).toEqual(["chime"]);
    expect(allowedMethods({ role: "manager", methods: [] })).toEqual(["chime"]);
    expect(allowedMethods({ role: "manager", methods: null })).toEqual(["chime"]);
  });

  it("follows the access the admin picked, in a fixed order, ignoring unknown values", () => {
    expect(allowedMethods({ role: "manager", methods: ["stripe"] })).toEqual(["stripe"]);
    expect(allowedMethods({ role: "manager", methods: ["stripe", "chime", "paypal"] })).toEqual(["chime", "stripe"]);
    expect(allowedViews({ role: "manager", methods: ["chime", "stripe"] })).toEqual(["chime", "stripe"]);
  });

  it("never lets the saved switch open a method the person lacks", () => {
    const stripeOnly = { role: "manager", methods: ["stripe"] };
    expect(resolveView("chime", stripeOnly)).toBe("stripe");
    expect(resolveView("all", stripeOnly)).toBe("stripe");
    expect(resolveView(undefined, { role: "manager" })).toBe("chime");
    expect(resolveView("all", { role: "admin" })).toBe("all");
  });
});

describe("import duplicate key", () => {
  const row = { entry_date: "2026-12-03", account_name: "Digital Deskify", customer_name: "a@b.com", amount: 5, status: "Deposit", office: "VorteX", shift: "Morning" };

  it("keeps Chime keys unchanged when there is no order number", () => {
    expect(entryKey(row)).toBe("2026-12-03|digital deskify|a@b.com|5.00|deposit|vortex|morning");
    expect(entryKey({ ...row, order_number: null })).toBe(entryKey(row));
  });

  it("tells apart two same-amount Stripe payments by order number", () => {
    expect(entryKey({ ...row, order_number: "pi_1" })).not.toBe(entryKey({ ...row, order_number: "pi_2" }));
    expect(entryKey({ ...row, order_number: " PI_1 " })).toBe(entryKey({ ...row, order_number: "pi_1" }));
  });
});
