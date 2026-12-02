import { access, readFile, readdir, writeFile } from "node:fs/promises";

const snapshot = JSON.parse(await readFile("src/data/generated-publication.json", "utf8"));
if (snapshot) await writeFile("out/app-ads.txt", snapshot.appAds);

const locale = snapshot?.settings?.defaultLocale === "tr" ? "tr" : "en";
const directory = `out/${locale}/legal`;
const redirects = await readFile("out/_redirects", "utf8");
const entries = await readdir(directory, { withFileTypes: true });
const aliases = [];
for (const entry of entries) {
  if (!entry.isDirectory() || !/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(entry.name)) continue;
  const exists = await access(`${directory}/${entry.name}/privacy.html`).then(() => true, () => false);
  if (exists) aliases.push(`/${entry.name}/privacy-policy /${locale}/legal/${entry.name}/privacy 302`);
}
await writeFile("out/_redirects", [redirects.trimEnd().replace(/ \/en(?=[/ ])/g, ` /${locale}`), ...aliases].join("\n") + "\n");
