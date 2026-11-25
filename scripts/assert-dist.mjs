import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const trainedData = path.join("dist", "tessdata", "eng.traineddata");
const trained = statSync(trainedData, { throwIfNoEntry: false });
if (!trained || !trained.isFile() || trained.size < 1000) {
  console.error("dist is missing eng.traineddata");
  process.exit(1);
}

function walk(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath);
      continue;
    }
    if (!entry.name.endsWith(".js") && !entry.name.endsWith(".html") && !entry.name.endsWith(".css")) {
      continue;
    }
    const text = readFileSync(fullPath, "utf8").toLowerCase();
    if (text.includes("jsdelivr")) {
      console.error(fullPath, "references jsdelivr");
      process.exit(1);
    }
  }
}

walk("dist");
console.log("dist contains eng.traineddata and no jsdelivr reference.");
