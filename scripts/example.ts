import { writeFile, mkdir } from "node:fs/promises";
import { fixture } from "../src/providers/fixture.js";
import { cards } from "../src/renderers/dashboard.js";
import { createService } from "../src/service.js";
import { leetcodeCards } from "../src/renderers/leetcode.js";
import { leetcodeDemo } from "../src/providers/leetcode.js";
import { createLeetcodeService } from "../src/leetcode-service.js";
import { writeReadmePreviews } from "./readme.js";

const card = await createService(fixture)(true);
await mkdir("examples", { recursive: true });
for (const [name, render] of Object.entries(cards)) {
  const filename =
    name === "stats" ? "activity" : name === "activity" ? "recent" : name;
  await writeFile("examples/" + filename + ".svg", render(card));
}
const profile = await createLeetcodeService(leetcodeDemo)();
for (const [name, render] of Object.entries(leetcodeCards))
  await writeFile("examples/" + name + ".svg", render(profile));
await writeReadmePreviews();
console.log(
  "Demo cards saved under examples/. Open dashboard.svg, leetcode.svg or practice.svg there.",
);
