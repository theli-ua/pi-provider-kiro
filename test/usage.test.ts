import { afterEach, describe, expect, it, vi } from "vitest";
import type { KiroProviderUsage } from "../src/usage.js";
import { fetchKiroUsage, formatUsageCompact, formatUsageDisplay } from "../src/usage.js";

const creds = {
  access: "access-token",
  refresh: "refresh-token|client|secret|idc",
  expires: Date.now() + 60_000,
  clientId: "client",
  clientSecret: "secret",
  region: "us-east-1",
  authMethod: "idc" as const,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchKiroUsage", () => {
  it("maps a successful GetUsageLimits response into OAuthProviderUsage", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          nextDateReset: 1775001600,
          daysUntilReset: 6,
          subscriptionInfo: {
            subscriptionTitle: "KIRO FREE",
            subscriptionManagementTarget: "MANAGE",
          },
          overageConfiguration: {
            overageStatus: "DISABLED",
          },
          usageBreakdown: {
            resourceType: "CREDIT",
            displayName: "Credits",
            currentUsage: 0,
            currentUsageWithPrecision: 0,
            currentOverages: 0,
            currentOveragesWithPrecision: 0,
            usageLimit: 50,
            usageLimitWithPrecision: 50,
            unit: "CREDITS",
            overageCharges: 0,
            currency: "USD",
            freeTrialInfo: {
              currentUsage: 0,
              currentUsageWithPrecision: 0,
              usageLimit: 500,
              usageLimitWithPrecision: 500,
              freeTrialExpiry: 1774483200,
            },
          },
        }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const usage = await fetchKiroUsage(creds);

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(usage.subscriptionTitle).toBe("KIRO FREE");
    expect(usage.daysUntilReset).toBe(6);
    expect(usage.overageStatus).toBe("DISABLED");
    expect(usage.manageUrl).toBe("https://app.kiro.dev/account/usage");
    expect(usage.usageBuckets?.[0]).toMatchObject({
      label: "Credits",
      usedDisplay: "0",
      limitDisplay: "50",
      unit: "CREDITS",
      bonus: {
        label: "Bonus credits",
        usedDisplay: "0",
        limitDisplay: "500",
      },
    });
  });

  it("falls back to a profileArn after initial GetUsageLimits attempts fail", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 403, statusText: "Forbidden", text: () => Promise.resolve("x") })
      .mockResolvedValueOnce({ ok: false, status: 403, statusText: "Forbidden", text: () => Promise.resolve("x") })
      .mockResolvedValueOnce({ ok: false, status: 403, statusText: "Forbidden", text: () => Promise.resolve("x") })
      .mockResolvedValueOnce({ ok: false, status: 403, statusText: "Forbidden", text: () => Promise.resolve("x") })
      .mockResolvedValueOnce({ ok: false, status: 403, statusText: "Forbidden", text: () => Promise.resolve("x") })
      .mockResolvedValueOnce({ ok: false, status: 403, statusText: "Forbidden", text: () => Promise.resolve("x") })
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ profiles: [{ arn: "arn:aws:codewhisperer:us-east-1:123:profile/test" }] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            subscriptionInfo: { subscriptionTitle: "KIRO PRO+" },
            overageConfiguration: { overageStatus: "DISABLED" },
            usageBreakdown: {
              resourceType: "CREDIT",
              displayName: "Credits",
              currentUsage: 0,
              currentOverages: 0,
              usageLimit: 2000,
              overageCharges: 0,
              currency: "USD",
            },
          }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const usage = await fetchKiroUsage(creds);

    expect(usage.subscriptionTitle).toBe("KIRO PRO+");
    const finalCall = fetchMock.mock.calls.at(-1);
    expect(finalCall?.[1]?.body).toContain("profileArn");
  });
});

describe("formatUsageDisplay", () => {
  it("formats usage matching kiro-cli output — header, credits line, progress bar + pct on same line", () => {
    const usage: KiroProviderUsage = {
      subscriptionTitle: "KIRO FREE",
      resetAt: new Date(2025, 5, 1).toISOString(), // June 1
      daysUntilReset: 21,
      overageStatus: "DISABLED",
      manageUrl: "https://app.kiro.dev/account/usage",
      usageBuckets: [
        {
          id: "CREDIT",
          label: "Credits",
          resourceType: "CREDIT",
          usedDisplay: "48.66",
          limitDisplay: "50",
          unit: "CREDITS",
        },
      ],
    };

    const output = formatUsageDisplay(usage);

    // Header
    expect(output).toContain("Estimated Usage | resets on 06/01 | KIRO FREE");
    // Credits line
    expect(output).toContain("Credits (48.66 of 50 covered in plan)");
    // Progress bar and percentage on the same line
    const lines = output.split("\n");
    const barLine = lines.find((l) => l.includes("█"));
    expect(barLine).toBeDefined();
    expect(barLine).toMatch(/█.*\s+\d+%$/);
    expect(barLine).toContain("97%");
    // Overages
    expect(output).toContain("Overages: Disabled");
    // Footer
    expect(output).toContain("To manage your plan or configure overages navigate to https://app.kiro.dev/account/usage");
  });

  it("falls back to daysUntilReset when resetAt is missing", () => {
    const now = new Date();
    const futureDate = new Date(now);
    futureDate.setDate(futureDate.getDate() + 15);
    const expectedMonth = String(futureDate.getMonth() + 1).padStart(2, "0");
    const expectedDay = String(futureDate.getDate()).padStart(2, "0");

    const usage: KiroProviderUsage = {
      subscriptionTitle: "KIRO PRO",
      daysUntilReset: 15,
      usageBuckets: [
        {
          id: "CREDIT",
          label: "Credits",
          resourceType: "CREDIT",
          usedDisplay: "100",
          limitDisplay: "2000",
        },
      ],
    };

    const output = formatUsageDisplay(usage);
    expect(output).toContain(`resets on ${expectedMonth}/${expectedDay}`);
  });

  it("handles missing limit — no progress bar shown", () => {
    const usage: KiroProviderUsage = {
      subscriptionTitle: "KIRO FREE",
      daysUntilReset: 10,
      usageBuckets: [
        {
          id: "CREDIT",
          label: "Credits",
          resourceType: "CREDIT",
          usedDisplay: "42.50",
          // no limitDisplay
        },
      ],
    };

    const output = formatUsageDisplay(usage);
    expect(output).toContain("Credits (42.50)");
    expect(output).not.toContain("█");
  });

  it("handles missing overage status — no Overages line shown", () => {
    const usage: KiroProviderUsage = {
      subscriptionTitle: "KIRO FREE",
      daysUntilReset: 10,
      usageBuckets: [
        {
          id: "CREDIT",
          label: "Credits",
          resourceType: "CREDIT",
          usedDisplay: "10",
          limitDisplay: "50",
        },
      ],
    };

    const output = formatUsageDisplay(usage);
    expect(output).not.toContain("Overages:");
  });

  it("handles empty usage buckets gracefully", () => {
    const usage: KiroProviderUsage = {
      subscriptionTitle: "KIRO FREE",
      daysUntilReset: 10,
    };

    const output = formatUsageDisplay(usage);
    expect(output).toContain("Estimated Usage");
    expect(output).toContain("KIRO FREE");
  });

  it("prefers CREDIT bucket when multiple buckets exist", () => {
    const usage: KiroProviderUsage = {
      subscriptionTitle: "KIRO PRO+",
      daysUntilReset: 20,
      usageBuckets: [
        {
          id: "TOKEN",
          label: "Tokens",
          resourceType: "TOKEN",
          usedDisplay: "5000",
          limitDisplay: "100000",
        },
        {
          id: "CREDIT",
          label: "Credits",
          resourceType: "CREDIT",
          usedDisplay: "48.66",
          limitDisplay: "50",
        },
      ],
    };

    const output = formatUsageDisplay(usage);
    expect(output).toContain("Credits (48.66 of 50 covered in plan)");
    expect(output).not.toContain("Tokens (5000");
  });
});

describe("formatUsageCompact", () => {
  it("formats with limit — e.g. '48.66/50 credits'", () => {
    const usage: KiroProviderUsage = {
      usageBuckets: [
        {
          id: "CREDIT",
          label: "Credits",
          resourceType: "CREDIT",
          usedDisplay: "48.66",
          limitDisplay: "50",
        },
      ],
    };

    expect(formatUsageCompact(usage)).toBe("48.66/50 credits");
  });

  it("formats without limit — e.g. '48.66 credits'", () => {
    const usage: KiroProviderUsage = {
      usageBuckets: [
        {
          id: "CREDIT",
          label: "Credits",
          resourceType: "CREDIT",
          usedDisplay: "48.66",
        },
      ],
    };

    expect(formatUsageCompact(usage)).toBe("48.66 credits");
  });

  it("returns undefined when no buckets", () => {
    expect(formatUsageCompact({})).toBeUndefined();
  });

  it("prefers CREDIT bucket over others", () => {
    const usage: KiroProviderUsage = {
      usageBuckets: [
        {
          id: "TOKEN",
          label: "Tokens",
          resourceType: "TOKEN",
          usedDisplay: "5000",
          limitDisplay: "100000",
        },
        {
          id: "CREDIT",
          label: "Credits",
          resourceType: "CREDIT",
          usedDisplay: "1.5",
          limitDisplay: "50",
        },
      ],
    };

    expect(formatUsageCompact(usage)).toBe("1.5/50 credits");
  });
});
