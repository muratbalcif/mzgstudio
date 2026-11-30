import { expect, test } from "@playwright/test";

test("dashboard uses API data and switches between Turkish and English",async({page,isMobile})=>{
  await page.route("http://localhost:8787/api/v1/admin/**",async(route)=>{
    const url=new URL(route.request().url());
    const name=url.pathname.split("/").at(-1);
    const payload=name==="me"?{id:"owner",email:"owner@example.test",role:"OWNER"}:
      name==="dashboard"?{products:[{category:"apps",status:"PUBLISHED",count:1}],messages:[],stores:[],publications:[],activity:[],views:0,clicks:0,platforms:[]}:
      {items:[{id:"product",name:"YonaBaby",slug:"yonababy",status:"PUBLISHED",display_order:1}],total:1};
    await route.fulfill({status:200,json:payload,headers:{"Access-Control-Allow-Origin":"http://localhost:5173","Access-Control-Allow-Credentials":"true"}});
  });
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"Kontrol paneli"})).toBeVisible();
  await page.getByRole("button",{name:"Dil",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Dashboard"})).toBeVisible();
  if(isMobile)await page.getByRole("button",{name:"Menu",exact:true}).click();
  await page.getByRole("navigation").getByRole("button",{name:"Mobile apps",exact:true}).click();
  await expect(page.getByRole("cell",{name:"YonaBaby",exact:true})).toBeVisible();
});
