import { readFileSync as read, writeFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const target = "../skills/jk-yearsreview/assets/";
const assets = readdirSync("dist/assets");
for (const ext of ["js", "css"]) {
  const files = assets.filter((s) => s.endsWith("." + ext));
  assert.equal(files.length, 1);
  const data = read("dist/assets/" + files[0], "utf8");
  assert(!/(?:\/Users\/|file:\/\/\/|flomo@|window\.__review\s*=)/i.test(data));
  if (ext === "css") assert(!/url\(["']?(?!data:)[a-z.]/.test(data));
  writeFileSync(target + "viewer." + ext, data);
}
const notices = [
  "react",
  "react-dom",
  "scheduler",
  "lucide-react",
  "three",
  "@fontsource-variable/geist",
  "@fontsource-variable/geist-mono",
  "remotion",
]
  .map((name) => {
    const base = "node_modules/" + name + "/";
    const info = JSON.parse(read(base + "package.json", "utf-8"));
    const licenses = readdirSync(base).filter((file) =>
      /^(LICENSE|THIRD_PARTY_LICENSES)(\.md|\.txt)?$/i.test(file),
    );
    assert(licenses.length);
    return (
      name +
      " " +
      info.version +
      "\n\n" +
      licenses.map((file) => read(base + file, "utf-8")).join("\n")
    );
  })
  .join("\n\n");
writeFileSync(target + "NOTICES.txt", notices);
