import { readFile, writeFile } from "node:fs/promises";
const snapshot = JSON.parse(await readFile("src/data/generated-publication.json", "utf8"));
if (snapshot) {
  await writeFile("out/app-ads.txt", snapshot.appAds);
  if (snapshot.settings?.defaultLocale === "tr") {
    const redirects = await readFile("out/_redirects","utf8");
    await writeFile("out/_redirects", redirects.replace(/ \/en(?=[/ ])/g," /tr"));
  }
}
