import { expect, it, vi } from "vitest";

// Exercise the browser script with a tiny form double. No real clipboard or network.
it("previews a demo and submits only reviewed numbers to loopback", async () => {
  const form = {};
  const fields = {};
  const cards = [{ firstElementChild: {} }, { firstElementChild: {} }];
  const byId = (id) =>
    (fields[id] ??= {
      value: "",
      get valueAsNumber() {
        return this.value === "" ? NaN : Number(this.value);
      },
    });
  const post = vi.fn(async () => new Response(null, { status: 204 }));
  vi.stubGlobal("document", {
    body: { dataset: { saved: "false", username: "rahul_kumar000" } },
    getElementById: byId,
    querySelectorAll: () => cards,
    querySelector: () => form,
  });
  vi.stubGlobal("window", { scrollTo: vi.fn() });
  vi.stubGlobal("fetch", post);
  try {
    await import("../scripts/editor.js");
    expect(cards[0].href).toMatch(/^\/demo\//);
    fields.paste = {
      value:
        "Unrelated text\nEasy\n15/900\nMed.\n20/2100\nHard 3/900\n1,020 submissions in the past one year\nTotal active days: 80\nMax streak: 9\nContest Rating\n1,600\nAttended\n2",
    };
    fields.fill.onclick();
    expect(post).not.toHaveBeenCalled();
    expect(fields.paste.value).toBe("");
    expect(fields.medium.value).toBe("20");
    fields.medium.value = "21";
    byId("badges").value = "50, 100";
    await form.onsubmit({ preventDefault() {} });
    expect(post).toHaveBeenCalledOnce();
    const [url, options] = post.mock.calls[0];
    expect(url).toBe("/save");
    expect(JSON.parse(options.body)).toEqual({
      easy: 15,
      medium: 21,
      hard: 3,
      practice: { submissions: 1020, activeDays: 80, longestStreak: 9 },
      contest: { rating: 1600, attended: 2 },
      badges: [50, 100],
    });
    expect(cards.map((c) => c.firstElementChild.src)).toEqual([
      "/manual/api/leetcode?username=rahul_kumar000",
      "/manual/api/practice?username=rahul_kumar000",
    ]);
  } finally {
    vi.unstubAllGlobals();
  }
});
