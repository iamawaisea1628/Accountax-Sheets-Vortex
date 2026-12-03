import { describe, expect, it } from "vitest";
import { addEntry, balanceOf, differenceOf, emptySums, r2, summaryBalanceOf, type Sums } from "./closing";

/*
 * NOTE ON FIXTURES
 * All numbers below are hand-made guesses, not copied from a real Closing or
 * Summary-Month sheet. They check that the code follows the formulas written in
 * lib/closing.ts. Once a real month of sheet data is available, add a test that
 * feeds those rows in and compares against the sheet's own totals.
 */

type Row = { entry_type: "main" | "service"; status: string; amount: number | string; office: string | null };
const main = (status: string, amount: number | string, office: string | null = "Office A"): Row =>
  ({ entry_type: "main", status, amount, office });
const svc = (status: string, amount: number | string, office: string | null = "Office A"): Row =>
  ({ entry_type: "service", status, amount, office });

const sumsOf = (rows: Row[]): Sums => {
  const s = emptySums();
  // amount is typed as number on Entry, but Supabase returns numeric columns as strings
  for (const r of rows) addEntry(s, r as Parameters<typeof addEntry>[1]);
  return s;
};

describe("addEntry: which column each status lands in", () => {
  const cases: [string, Row, Partial<Sums>][] = [
    ["main Opening", main("Opening", 100), { opening: 100 }],
    ["main Deposit", main("Deposit", 100), { deposit: 100 }],
    ["main Redeem", main("Redeem", 100), { redeem: 100 }],
    ["service Deposit", svc("Deposit", 100), { depositService: 100 }],
    ["service Redeem", svc("Redeem", 100), { redeemService: 100 }],
    ["Withdraw", main("Withdraw", 100), { withdraw: 100 }],
    ["Transfer In", main("Transfer In", 100), { transfer: 100 }],
    ["Transfer Out", main("Transfer Out", 100), { transfer: -100 }],
    ["Ads", main("Ads", 100), { ads: 100 }],
    ["Other Transaction", main("Other Transaction", 100), { other: 100 }],
    ["Other (legacy label)", main("Other", 100), { other: 100 }],
    ["Written Off", main("Written Off", 100), { writtenOff: 100 }],
    ["Outdoor In", main("Outdoor In", 100), { outdoorIn: 100 }],
    ["Outdoor Out", main("Outdoor Out", 100), { outdoorOut: 100 }],
  ];
  it.each(cases)("%s", (_name, row, expected) => {
    expect(sumsOf([row])).toEqual({ ...emptySums(), ...expected });
  });

  it("ignores Opening on a service entry (only main entries carry opening)", () => {
    expect(sumsOf([svc("Opening", 100)])).toEqual(emptySums());
  });

  it("ignores statuses it does not know", () => {
    expect(sumsOf([main("Refund", 100)])).toEqual(emptySums());
  });

  it("matches built-in names without caring about case", () => {
    expect(sumsOf([main("deposit", 50)])).toEqual({ ...emptySums(), deposit: 50 });
  });

  it("adds every service entry from the Unconfirmed office to unconfirmed, on top of its normal column", () => {
    expect(sumsOf([svc("Deposit", 40, "Unconfirmed")])).toEqual({ ...emptySums(), depositService: 40, unconfirmed: 40 });
  });

  it("does not treat a main entry from the Unconfirmed office as unconfirmed", () => {
    expect(sumsOf([main("Deposit", 40, "Unconfirmed")])).toEqual({ ...emptySums(), deposit: 40 });
  });

  it("accepts amounts that arrive as strings", () => {
    expect(sumsOf([main("Deposit", "1250.50"), main("Deposit", "49.50")]).deposit).toBe(1300);
  });

  it("accumulates many rows into the same totals", () => {
    const s = sumsOf([main("Deposit", 100), main("Deposit", 250), main("Transfer In", 30), main("Transfer Out", 50)]);
    expect(s.deposit).toBe(350);
    expect(s.transfer).toBe(-20);
  });
});

describe("balanceOf (Closing sheet balance)", () => {
  it("is zero for an empty account", () => {
    expect(balanceOf(emptySums())).toBe(0);
  });

  it("adds and subtracts each column with the right sign", () => {
    // One of each column, with distinct amounts so a wrong sign shows up as a different total.
    const s: Sums = {
      opening: 1000, deposit: 500, transfer: 200, outdoorIn: 50, outdoorOut: 20, redeem: 300, withdraw: 100,
      ads: 10, depositService: 80, redeemService: 40, other: 5, unconfirmed: 7, writtenOff: 3,
    };
    // 1000 + 500 + 200 + 50 - 20 - 300 - 100 - 10 + 80 - 40 - 5 - 7 - 3 = 1345
    expect(balanceOf(s)).toBe(1345);
  });

  it.each([
    ["opening", 1], ["deposit", 1], ["transfer", 1], ["outdoorIn", 1], ["depositService", 1],
    ["outdoorOut", -1], ["redeem", -1], ["withdraw", -1], ["ads", -1], ["redeemService", -1],
    ["other", -1], ["unconfirmed", -1], ["writtenOff", -1],
  ] as [keyof Sums, number][])("%s counts as %i", (key, sign) => {
    expect(balanceOf({ ...emptySums(), [key]: 10 })).toBe(10 * sign);
  });

  it("cancels out an unconfirmed service deposit", () => {
    // +40 as Deposit-Service, -40 as Unconfirmed
    expect(balanceOf(sumsOf([svc("Deposit", 40, "Unconfirmed")]))).toBe(0);
  });

  it("subtracts an unconfirmed service redeem twice (current behaviour)", () => {
    // -40 as Redeem-Service and -40 again as Unconfirmed. Kept as-is to match the code;
    // confirm against the sheet whether this is intended.
    expect(balanceOf(sumsOf([svc("Redeem", 40, "Unconfirmed")]))).toBe(-80);
  });

  it("rounds away floating point noise", () => {
    expect(balanceOf(sumsOf([main("Deposit", 0.1), main("Deposit", 0.2)]))).toBe(0.3);
  });

  it("handles a realistic shift for one account", () => {
    const rows = [
      main("Deposit", 1200), main("Deposit", 850.75), main("Deposit", 430.25),
      main("Redeem", 600), main("Redeem", 275.5),
      svc("Deposit", 300), svc("Deposit", 150, "Unconfirmed"), svc("Redeem", 90),
      main("Transfer In", 500), main("Transfer Out", 200),
      main("Withdraw", 400), main("Ads", 35), main("Other Transaction", 12.5),
      main("Outdoor In", 60), main("Outdoor Out", 25), main("Written Off", 18),
    ];
    // deposit 2481, redeem 875.5, depositService 450, redeemService 90, unconfirmed 150,
    // transfer 300, withdraw 400, ads 35, other 12.5, outdoorIn 60, outdoorOut 25, writtenOff 18
    // 2481 + 300 + 60 - 25 - 875.5 - 400 - 35 + 450 - 90 - 12.5 - 150 - 18 = 1685
    expect(balanceOf(sumsOf(rows))).toBe(1685);
  });
});

describe("differenceOf (Closing sheet difference)", () => {
  it("is zero when the counted closing matches previous closing plus balance", () => {
    expect(differenceOf(2685, 1000, 1685)).toBe(0);
  });

  it("is positive when there is more money than the books expect", () => {
    expect(differenceOf(2700, 1000, 1685)).toBe(15);
  });

  it("is negative when money is missing", () => {
    expect(differenceOf(2600, 1000, 1685)).toBe(-85);
  });

  it("works with a negative balance for the shift", () => {
    expect(differenceOf(400, 500, -100)).toBe(0);
  });

  it("rounds to cents", () => {
    // 0.1 + 0.2 is 0.30000000000000004, so the raw result is a tiny negative number.
    // r2 turns it into -0, which fmtMoney still shows as "$0.00" (-0 < 0 is false).
    expect(Math.abs(differenceOf(0.3, 0.1, 0.2))).toBe(0);
  });
});

describe("summaryBalanceOf (Summary-Month balance)", () => {
  it("uses the opening argument and ignores sums.opening", () => {
    const s = { ...emptySums(), opening: 999, deposit: 100 };
    expect(summaryBalanceOf(s, 50)).toBe(150);
  });

  it("does not subtract unconfirmed", () => {
    const s = { ...emptySums(), depositService: 40, unconfirmed: 40 };
    expect(summaryBalanceOf(s, 0)).toBe(40);
    expect(balanceOf(s)).toBe(0);
  });

  it("matches balanceOf when there is nothing unconfirmed and opening is the same", () => {
    const s: Sums = {
      opening: 1000, deposit: 500, transfer: 200, outdoorIn: 50, outdoorOut: 20, redeem: 300, withdraw: 100,
      ads: 10, depositService: 80, redeemService: 40, other: 5, unconfirmed: 0, writtenOff: 3,
    };
    expect(summaryBalanceOf(s, s.opening)).toBe(balanceOf(s));
  });

  it("adds carried-over opening to opening entries the way the Summaries page does", () => {
    // SummariesClient passes r2(previous closings + sums.opening) as the opening figure.
    const s = sumsOf([main("Opening", 250), main("Deposit", 1000), main("Redeem", 400)]);
    const opening = r2(1500 + s.opening);
    expect(summaryBalanceOf(s, opening)).toBe(2350);
  });
});

describe("r2", () => {
  it("rounds to two decimals", () => {
    expect(r2(1.234)).toBe(1.23);
    expect(r2(1.236)).toBe(1.24);
    expect(r2(-1.236)).toBe(-1.24);
  });

  it("does not round 1.005 up the way a spreadsheet ROUND would (known float edge)", () => {
    // 1.005 is stored as 1.00499999..., so Math.round gives 1.00. Google Sheets shows 1.01.
    // Only matters for amounts with a half cent; documented here so it is not a surprise.
    expect(r2(1.005)).toBe(1);
  });
});
