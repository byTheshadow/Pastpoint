const fs = require("fs");
const path = require("path");
const file = path.join(__dirname, "../src/ui/paper.css");
let s = fs.readFileSync(file, "utf8");
const before = s;
s = s.replace(/rgba\(\s*47,\s*107,\s*255,\s*([0-9.]+)\s*\)/g, (_, a) => {
  const pct = Math.round(parseFloat(a) * 1000) / 10;
  return `color-mix(in srgb, var(--blue) ${pct}%, transparent)`;
});
if (s === before) {
  console.error("no rgba matches");
  process.exit(1);
}
fs.writeFileSync(file, s);
console.log("replaced");
