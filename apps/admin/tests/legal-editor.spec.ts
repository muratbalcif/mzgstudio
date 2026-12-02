import { expect, test } from "@playwright/test";

test("writes and previews a bilingual privacy policy for a draft app", async ({ page, isMobile }) => {
  let saved: unknown;
  await page.route("http://localhost:8787/api/v1/admin/**", async (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname.split("/").at(-1);
    const headers = {
      "Access-Control-Allow-Origin":"http://localhost:5173",
      "Access-Control-Allow-Credentials":"true",
      "Access-Control-Allow-Headers":"Content-Type, X-MZG-Request",
      "Access-Control-Allow-Methods":"GET, POST, OPTIONS",
    };
    if (request.method() === "OPTIONS") return route.fulfill({ status:204, headers });
    if (request.method() === "POST") saved = request.postDataJSON();
    const json = endpoint==="me" ? { id:"owner",email:"owner@example.test",role:"OWNER" }
      : endpoint==="products" ? { items:[{ id:"reflex",name:"Reflex Rush",slug:"reflex-rush",status:"DRAFT" }],total:1 }
      : { items:[] };
    await route.fulfill({ json, headers });
  });
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"Kontrol paneli"})).toBeVisible();
  if (isMobile) await page.getByRole("button",{name:"Menü",exact:true}).click();
  await page.getByRole("navigation").getByRole("button",{name:"Yasal belgeler",exact:true}).click();
  await page.getByRole("combobox",{name:"Uygulama",exact:true}).selectOption("reflex");
  await expect(page.getByText("https://mzgstudio.com/reflex-rush/privacy-policy",{exact:true})).toBeVisible();
  await page.getByLabel("Gizlilik politikası",{exact:true}).fill("# Gizlilik\n\nPolitika metni.");
  await page.getByRole("button",{name:"EN",exact:true,pressed:false}).click();
  await page.getByLabel("Privacy policy",{exact:true}).fill("Privacy text.");
  await page.getByRole("button",{name:"Önizleme",exact:true}).click();
  await expect(page.getByText("Privacy text.",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Taslağı kaydet"}).click();
  await expect.poll(()=>saved).toMatchObject({productId:"reflex",kind:"privacy",publish:false,body:{tr:"# Gizlilik\n\nPolitika metni.",en:"Privacy text."}});
});
