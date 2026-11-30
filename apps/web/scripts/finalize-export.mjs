import { readFile, writeFile } from "node:fs/promises";
const snapshot = JSON.parse(await readFile("src/data/generated-publication.json", "utf8"));
if (snapshot) await writeFile("out/app-ads.txt", snapshot.appAds);
