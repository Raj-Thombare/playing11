const fs = require("fs");
const file = process.argv[2];
let h = fs.readFileSync(file, "utf8");
// strip scripts/styles
h = h.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ");
h = h.replace(/<[^>]+>/g, "\n");
h = h.replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/&#x2F;/g, "/");
h = h.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n");
const lines = h.split("\n").map((s) => s.trim()).filter(Boolean);
console.log(lines.join("\n"));
// also write raw text for search
fs.writeFileSync(file + ".txt", lines.join("\n"));
