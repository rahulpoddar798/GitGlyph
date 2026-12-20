// Only read text the user explicitly pasted into this local form.
const byId = (id) => document.getElementById(id);
const number = (id) => byId(id).valueAsNumber;
const patterns = {
  easy: /\bEasy\s*:?\s*([\d,]+)\s*\//i,
  medium: /\bMed(?:ium|\.)?\s*:?\s*([\d,]+)\s*\//i,
  hard: /\bHard\s*:?\s*([\d,]+)\s*\//i,
  submissions:
    /\b(\d[\d,]{0,12})\s+submissions?\s+in\s+(?:the\s+)?(?:past|last)\s+(?:one\s+|1\s+)?year/i,
  activeDays: /\b(?:total\s+)?active\s+days\s*:?\s*([\d,]+)/i,
  longestStreak: /\b(?:max|longest)\s+streak\s*:?\s*([\d,]+)/i,
  rating: /\bcontest\s+rating\s*:?\s*([\d,]+(?:\.\d+)?)/i,
  attended: /\battended\s*:?\s*([\d,]+)/i,
};
byId("fill").onclick = () => {
  let count = 0;
  for (const [field, pattern] of Object.entries(patterns)) {
    const match = byId("paste").value.match(pattern);
    if (match) {
      byId(field).value = match[1].replaceAll(",", "");
      count++;
    }
  }
  byId("paste").value = "";
  byId("message").textContent = count
    ? "Filled " + count + " fields. Check each number before saving."
    : "No matching labels. Enter the counts below.";
};

function preview(saved) {
  byId("caption").textContent = saved
    ? "Local snapshot · Save new counts after solving more problems. Select a card for its SVG."
    : "Demo from 19 December 2026 · Save your current public numbers below to replace this preview.";
  document.querySelectorAll("#cards a").forEach((link, i) => {
    const path = i ? "practice" : "leetcode";
    link.href =
      (saved ? "/manual" : "/demo") +
      "/api/" +
      path +
      "?username=" +
      document.body.dataset.username;
    link.firstElementChild.src = link.href;
  });
}
preview(document.body.dataset.saved === "true");

document.querySelector("form").onsubmit = async (event) => {
  event.preventDefault();
  const data = {
    easy: number("easy"),
    medium: number("medium"),
    hard: number("hard"),
    practice: {
      submissions: number("submissions"),
      activeDays: number("activeDays"),
      longestStreak: number("longestStreak"),
    },
  };
  if (byId("rating").value || byId("attended").value) {
    data.contest = { rating: number("rating"), attended: number("attended") };
  }
  const badges = byId("badges").value.trim();
  if (badges) data.badges = badges.split(",").map(Number);
  byId("problem").textContent = "";
  try {
    const response = await fetch("/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (response.status === 400) {
      byId("problem").textContent =
        "Check that days and streaks fit the submission total, that a rating has a contest count, and that badges are distinct.";
      return;
    }
    if (!response.ok) throw Error();
    preview(true);
    window.scrollTo(0, 0);
  } catch {
    byId("problem").textContent =
      "Could not save the snapshot. Check that the local editor is running.";
  }
};
