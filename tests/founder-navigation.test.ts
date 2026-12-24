import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { POST as login } from "@/app/api/founder-login/route";
import { FOUNDER_COOKIE } from "@/lib/founder-auth";

afterEach(() => vi.unstubAllEnvs());

const admin = "admin-soo-rich.vercel.app";
const user = "soo-rich.vercel.app";
const nav = {"sec-fetch-site":"cross-site","sec-fetch-mode":"navigate","sec-fetch-dest":"document"};
const syntheticPassword = "synthetic-founder-test-only";
const request = (host: string, path: string, method = "GET", headers: Record<string,string> = {}) =>
  new NextRequest("https://" + host + path,{method,headers:{host,...headers}});
const setup = () => {
  vi.stubEnv("VERCEL","1");
  vi.stubEnv("SPLIT_HOSTS","on");
  vi.stubEnv("FOUNDER_PASSWORD",syntheticPassword);
};
const passed = (response: Response) => response.headers.get("x-middleware-next") === "1";

it("accepts cross-site document clicks and follows both live founder links to sign-in", async () => {
  setup();
  expect(passed(await proxy(request(user,"/","GET",nav)))).toBe(true);
  const userLogin = await proxy(request(user,"/founder-login","GET",nav));
  expect(userLogin.status).toBe(307);
  expect(userLogin.headers.get("location")).toBe("https://" + admin + "/founder-login");
  const root = await proxy(request(admin,"/","GET",nav));
  expect(root.status).toBe(307);
  expect(root.headers.get("location")).toBe("https://" + admin + "/dashboard");
  const dash = await proxy(request(admin,"/dashboard","GET",nav));
  expect(dash.status).toBe(303);
  expect(dash.headers.get("location")).toBe("https://" + admin + "/founder-login?next=%2Fdashboard");
  const page = await proxy(request(admin,"/founder-login","GET",nav));
  expect(passed(page)).toBe(true);
  expect(page.headers.get("Referrer-Policy")).toBe("same-origin");
  expect((await proxy(request(admin,"/dashboard","GET",{...nav,cookie:"soo_founder=forged"}))).status).toBe(303);
  expect((await proxy(request(user,"/dashboard","GET",nav))).status).toBe(404);
});

it("keeps cross-site API reads, non-document fetches, posts and untrusted login origins blocked", async () => {
  setup();
  expect((await proxy(request(admin,"/api/leads","GET",nav))).status).toBe(403);
  expect((await proxy(request(admin,"/founder-login","GET",{"sec-fetch-site":"cross-site","sec-fetch-mode":"cors","sec-fetch-dest":"empty"}))).status).toBe(403);
  expect((await proxy(request(admin,"/api/founder-login","POST",{...nav,origin:"https://" + admin}))).status).toBe(403);
  expect((await proxy(request(admin,"/api/founder-login","POST",{origin:"https://attacker.example",referer:"https://"+admin+"/founder-login"}))).status).toBe(403);
  expect((await proxy(request(admin,"/api/founder-login","POST",{referer:"https://attacker.example/founder-login"}))).status).toBe(403);
  expect((await proxy(request(admin,"/api/founder-login","POST",{origin:"null",referer:"https://"+admin+"/founder-login"}))).status).toBe(403);
  expect((await proxy(request(admin,"/api/founder-login","POST"))).status).toBe(403);
  expect((await proxy(request(admin,"/api/founder-login","POST",{referer:"https://"+admin+"/other-page"}))).status).toBe(403);
  expect((await proxy(request(admin,"/api/metrics","POST",{referer:"https://"+admin+"/founder-login"}))).status).toBe(403);
  expect((await proxy(request(admin,"/api/leads"))).status).toBe(401);
  expect((await proxy(request(user,"/api/founder-login","POST",{origin:"https://"+user}))).status).toBe(404);
  expect((await proxy(request(user,"/"))).headers.get("Referrer-Policy")).toBe("no-referrer");
});

it("accepts modern same-origin and older same-origin login forms, then grants only a valid founder session", async () => {
  setup();
  expect(passed(await proxy(request(admin,"/api/founder-login","POST",{origin:"https://"+admin})))).toBe(true);
  expect(passed(await proxy(request(admin,"/api/founder-login","POST",{origin:"null","sec-fetch-site":"same-origin"})))).toBe(true);
  expect(passed(await proxy(request(admin,"/api/founder-login","POST",{referer:"https://"+admin+"/founder-login?next=%2Fdashboard"})))).toBe(true);
  const response = await login(new Request("https://"+admin+"/api/founder-login",{
    method:"POST",headers:{host:admin},body:new URLSearchParams({password:syntheticPassword,next:"/dashboard"})
  }));
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe("https://"+admin+"/dashboard");
  const cookie = response.headers.get("set-cookie")!;
  expect(cookie).toContain("HttpOnly");
  expect(cookie).toContain("Secure");
  expect(cookie).toContain("SameSite=Lax");
  const key = cookie.split(";")[0];
  expect(key).toContain(FOUNDER_COOKIE+"=");
  expect(passed(await proxy(request(admin,"/dashboard","GET",{cookie:key})))).toBe(true);
  expect(passed(await proxy(request(admin,"/api/leads","GET",{cookie:key})))).toBe(true);
  expect((await proxy(request(user,"/api/leads","GET",{cookie:key}))).status).toBe(404);
});
