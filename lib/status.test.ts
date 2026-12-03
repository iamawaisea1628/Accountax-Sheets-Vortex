import { describe, expect, it } from "vitest";
import { addEntry, emptySums } from "./closing";
import { officeBalances } from "./balances";
import { makeKindOf } from "./status";

describe("statuses from the Lists page", () => {
  const kindOf = makeKindOf([
    { name: "Jama", kind: "deposit", method: "chime" },
    { name: "Wapsi", kind: "redeem", method: "chime" },
    { name: "Bonus", kind: "outdoor_in", method: "stripe" },
    { name: "Note", kind: "none", method: "chime" },
  ]);

  it("a renamed status keeps counting in its column", () => {
    const s = emptySums();
    addEntry(s, { entry_type: "main", status: "Jama", amount: 100, office: null }, kindOf("Jama", "chime"));
    addEntry(s, { entry_type: "service", status: "Wapsi", amount: 30, office: null }, kindOf("Wapsi", "chime"));
    expect(s).toEqual({ ...emptySums(), deposit: 100, redeemService: 30 });
  });

  it("a new status counts toward the column it was given", () => {
    expect(kindOf("bonus", "stripe")).toBe("outdoor_in");
  });

  it("a status set to Not Counted adds nothing, even if its name is built in elsewhere", () => {
    const s = emptySums();
    addEntry(s, { entry_type: "main", status: "Note", amount: 100, office: null }, kindOf("Note", "chime"));
    expect(s).toEqual(emptySums());
  });

  it("falls back to the built-in names for statuses not in the list", () => {
    expect(kindOf("Withdraw", "chime")).toBe("withdraw");
    expect(kindOf("Other", "chime")).toBe("other");
    expect(kindOf("Something", "chime")).toBe("none");
  });

  it("the method's own setting wins over another method's", () => {
    const k = makeKindOf([{ name: "Promo", kind: "ads", method: "chime" }, { name: "Promo", kind: "deposit", method: "stripe" }]);
    expect(k("Promo", "chime")).toBe("ads");
    expect(k("Promo", "stripe")).toBe("deposit");
  });

  it("Balances adds up renamed Deposit and Redeem statuses", () => {
    const { total } = officeBalances(
      [{ office: "A", status: "Jama", amount: 100, method: "chime" }, { office: "A", status: "Wapsi", amount: "40", method: "chime" }],
      ["A"], kindOf,
    );
    expect(total).toEqual({ deposit: 100, redeem: 40, balance: 60 });
  });
});
