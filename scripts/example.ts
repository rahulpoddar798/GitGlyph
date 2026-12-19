import { writeFile, mkdir } from "node:fs/promises";
import { fixture } from "../src/providers/fixture.js";
import { cards } from "../src/renderers/dashboard.js";
import { createService } from "../src/service.js";

const card = await createService(fixture)(true);
await mkdir("examples", { recursive: true });
for (const [name, render] of Object.entries(cards)) {
  const filename =
    name === "stats" ? "activity" : name === "activity" ? "recent" : name;
  await writeFile("examples/" + filename + ".svg", render(card));
}
console.log("Demo cards saved under examples/. Open examples/dashboard.svg");
