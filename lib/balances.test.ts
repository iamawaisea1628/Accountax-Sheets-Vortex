import { describe, expect, it } from "vitest";
import { monthRange, NO_OFFICE, officeBalances } from "./balances";

describe("office balances (Balance tab)", () => {
  it("adds Deposit and Redeem per office and Balance = Deposit - Redeem", () => {
    const { rows, total } = officeBalances([
      { office: "VorteX", status: "Deposit", amount: "1117.19" },
      { office: "VorteX", status: "Redeem", amount: 1982 },
      { office: "Casinoze", status: "Deposit", amount: 10 },
      { office: "Casinoze", status: "Withdraw", amount: 99 },
    ], ["VorteX", "Casinoze", "Lessonplay"]);
    expect(rows).toEqual([
      { office: "VorteX", deposit: 1117.19, redeem: 1982, balance: -864.81 },
      { office: "Casinoze", deposit: 10, redeem: 0, balance: 10 },
      { office: "Lessonplay", deposit: 0, redeem: 0, balance: 0 },
    ]);
    expect(total).toEqual({ deposit: 1127.19, redeem: 1982, balance: -854.81 });
  });

  it("keeps offices that are not in the list, and blank offices, as their own rows", () => {
    const { rows } = officeBalances([{ office: "Spinhub", status: "Deposit", amount: 30 }, { office: " ", status: "Deposit", amount: 5 }], ["VorteX"]);
    expect(rows.map((r) => r.office)).toEqual(["VorteX", "Spinhub", NO_OFFICE]);
  });

  it("finds the month's first and last day", () => {
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });
});
