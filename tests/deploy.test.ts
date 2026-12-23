import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { appBaseUrl, isAllowedHost } from "@/lib/deploy";
import { founderGate, isPublicPath, makeSessionValue, sessionIsValid, FOUNDER_COOKIE } from "@/lib/founder-auth";
import { POST as login } from "@/app/api/founder-login/route";
import { POST as signUp } from "@/app/api/leads/route";
import { GET as connections } from "@/app/api/connections/route";
import { QUIZ_QUESTIONS } from "@/lib/domain/catalog";

afterEach(() => vi.unstubAllEnvs());

const req = (url: string, init: { method?: string; headers?: Record<string, string>; body?: BodyInit } = {}) =>
  new NextRequest(url, { method: init.method ?? "GET", headers: init.headers, body: init.body });
const passed = (r: Response) => r.headers.get("x-middleware-next") === "1";

it("keeps the founder area behind the password and the user side open", () => {
  const founder = ["/dashboard", "/people", "/people/abc", "/approvals", "/replies", "/queue", "/learning", "/digest", "/ai-vs-rules", "/playground", "/docs", "/connections", "/something-new"];
  for (const p of founder) expect(isPublicPath(p, "GET"), p).toBe(false);
  const founderApi: [string, string][] = [
    ["/api/leads", "GET"], ["/api/leads/l_1", "GET"], ["/api/leads/l_1", "PATCH"], ["/api/leads/by-token/t", "GET"], ["/api/messages/m/decision", "POST"],
    ["/api/replies", "GET"], ["/api/replies/r", "POST"], ["/api/metrics", "GET"], ["/api/digest", "GET"], ["/api/learning", "GET"],
    ["/api/learning/eval", "POST"], ["/api/playground", "POST"], ["/api/connections", "POST"], ["/api/config/stock", "POST"],
    ["/api/stream", "GET"], ["/api/inbox/m", "GET"], ["/api/open/m", "POST"], ["/api/completion", "GET"],
  ];
  for (const [p, m] of founderApi) expect(isPublicPath(p, m), m + " " + p).toBe(false);
  const user: [string, string][] = [
    ["/", "GET"], ["/result/tok", "GET"], ["/confirm/tok", "GET"], ["/unsubscribe/tok", "GET"], ["/founder-login", "GET"],
    ["/api/leads", "POST"], ["/api/me/tok", "GET"], ["/api/me/tok", "DELETE"], ["/api/me/tok/reply", "POST"], ["/api/completion", "POST"],
    ["/api/card/tok", "GET"], ["/api/connections", "GET"], ["/sky.svg", "GET"], ["/_next/static/x.js", "GET"],
  ];
  for (const [p, m] of user) expect(isPublicPath(p, m), m + " " + p).toBe(true);
});

it("opens locally with no password, closes on a deployment with none, and checks the signed cookie", async () => {
  vi.stubEnv("FOUNDER_PASSWORD", "");
  expect(founderGate()).toBe("open");
  vi.stubEnv("VERCEL", "1");
  expect(founderGate()).toBe("closed");
  vi.stubEnv("FOUNDER_PASSWORD", "night-owl-42");
  expect(founderGate()).toBe("password");
  const good = await makeSessionValue();
  expect(await sessionIsValid(good)).toBe(true);
  expect(await sessionIsValid(good.slice(0, -1) + (good.endsWith("0") ? "1" : "0"))).toBe(false);
  expect(await sessionIsValid(await makeSessionValue(Date.now() - 13 * 3600 * 1000))).toBe(false);
  vi.stubEnv("FOUNDER_PASSWORD", "changed");
  expect(await sessionIsValid(good)).toBe(false);
});

it("accepts the deployment's own host and its own address in links", () => {
  expect(isAllowedHost("127.0.0.1:3417")).toBe(true);
  expect(isAllowedHost("soo-rich.vercel.app")).toBe(false);
  expect(appBaseUrl()).toBe("http://127.0.0.1:3417");
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "soo-rich.vercel.app");
  expect(isAllowedHost("soo-rich.vercel.app")).toBe(true);
  expect(appBaseUrl()).toBe("https://soo-rich.vercel.app");
  expect(appBaseUrl("https://soo-rich-git-x.vercel.app")).toBe("https://soo-rich-git-x.vercel.app");
  vi.stubEnv("APP_URL", "https://sleep.example.org/");
  expect(appBaseUrl("https://soo-rich.vercel.app")).toBe("https://sleep.example.org");
});

it("on a deployment: blocks founder pages and data without sign-in, keeps same-origin writes, then lets the founder in", async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("SPLIT_HOSTS", "off");
  vi.stubEnv("FOUNDER_PASSWORD", "night-owl-42");
  const host = "soo-rich.vercel.app", base = "https://" + host;
  const page = await proxy(req(base + "/dashboard", { headers: { host } }));
  expect(page.status).toBe(303);
  expect(page.headers.get("location")).toBe(base + "/founder-login?next=%2Fdashboard");
  const data = await proxy(req(base + "/api/leads", { headers: { host } }));
  expect(data.status).toBe(401);
  expect(passed(await proxy(req(base + "/", { headers: { host } })))).toBe(true);
  const signUpOk = await proxy(req(base + "/api/leads", { method: "POST", headers: { host, origin: base } }));
  expect(passed(signUpOk)).toBe(true);
  expect((await proxy(req(base + "/api/leads", { method: "POST", headers: { host, origin: "https://evil.example" } }))).status).toBe(403);
  expect((await proxy(req(base + "/api/leads", { method: "POST", headers: { host, origin: "http://" + host } }))).status).toBe(403);

  const wrong = await login(new Request(base + "/api/founder-login", { method: "POST", body: new URLSearchParams({ password: "nope", next: "/people" }) }));
  expect(wrong.status).toBe(303);
  expect(wrong.headers.get("location")).toContain("e=wrong");
  expect(wrong.headers.get("set-cookie")).toBeNull();
  const ok = await login(new Request(base + "/api/founder-login", { method: "POST", body: new URLSearchParams({ password: "night-owl-42", next: "//evil.example" }) }));
  expect(ok.headers.get("location")).toBe(base + "/dashboard");
  const cookie = ok.headers.get("set-cookie")!;
  expect(cookie).toContain("HttpOnly");
  expect(cookie).toContain("Secure");
  const value = cookie.split(";")[0].split("=")[1];
  const inside = await proxy(req(base + "/api/leads", { headers: { host, cookie: FOUNDER_COOKIE + "=" + value } }));
  expect(passed(inside)).toBe(true);
  expect(inside.headers.get("x-middleware-request-x-soo-founder")).toBe("1");

  // A browser can't claim to be the founder by sending the header itself.
  const forged = await proxy(req(base + "/api/connections", { headers: { host, "x-soo-founder": "1" } }));
  expect(forged.headers.get("x-middleware-request-x-soo-founder")).toBe("0");
});

it("on a deployment with no password, founder pages show the closed notice and data stays shut", async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("SPLIT_HOSTS", "off");
  vi.stubEnv("FOUNDER_PASSWORD", "");
  const host = "soo-rich.vercel.app", base = "https://" + host;
  const page = await proxy(req(base + "/people", { headers: { host } }));
  expect(page.headers.get("location")).toBe(base + "/founder-login");
  expect((await proxy(req(base + "/api/metrics", { headers: { host } }))).status).toBe(503);
});

it("gives a person only their own card after sign-up, never scores, routes or flags", async () => {
  const body = {
    name: "Mira", email: "mira@example.org", bedtime: "23:00", emailConsent: true, whatsappOptIn: false,
    openAnswer: "Work thoughts keep me up.", quizAnswers: Object.fromEntries(QUIZ_QUESTIONS.map((q) => [q.id, q.options[0].value])),
  };
  const res = await signUp(new Request("http://127.0.0.1:3417/api/leads", { method: "POST", body: JSON.stringify(body) }));
  expect(res.status).toBe(201);
  const json = await res.json();
  expect(Object.keys(json).sort()).toEqual(["me", "publicToken"]);
  expect(json.me.firstName).toBe("Mira");
  expect(json.me.temporary).toBe(true); // tests use memory storage, like a deployment
  expect(JSON.stringify(json)).not.toMatch(/intentScore|"route"|flags|reasons|mira@example\.org/);
  const plain = await (await connections(new Request("http://127.0.0.1:3417/api/connections"))).json();
  expect(Object.keys(plain)).toEqual(["plan"]);
});

it("splits one deployment into a user address and an admin address", async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "soo-rich.vercel.app");
  vi.stubEnv("FOUNDER_PASSWORD", "night-owl-42");
  const user = "soo-rich.vercel.app", admin = "admin-soo-rich.vercel.app";
  const at = (host: string, path: string, method = "GET") =>
    proxy(req("https://" + host + path, { method, headers: { host, origin: "https://" + host } }));

  // User address: the sleep check and a person's own pages, never the founder desk.
  expect(passed(await at(user, "/"))).toBe(true);
  expect(passed(await at(user, "/result/tok"))).toBe(true);
  expect(passed(await at(user, "/api/leads", "POST"))).toBe(true);
  for (const p of ["/dashboard", "/people", "/api/leads", "/api/metrics", "/api/stream"]) expect((await at(user, p)).status, p).toBe(404);
  const bookmarkedLogin = await at(user, "/founder-login");
  expect(bookmarkedLogin.status).toBe(307);
  expect(bookmarkedLogin.headers.get("location")).toBe("https://" + admin + "/founder-login");
  expect((await at(user, "/api/founder-login", "POST")).status).toBe(404);

  // Admin address: "/" opens the founder overview behind the password.
  const home = await at(admin, "/");
  expect(home.status).toBe(307);
  expect(home.headers.get("location")).toBe("https://" + admin + "/dashboard");
  const dash = await at(admin, "/dashboard");
  expect(dash.headers.get("location")).toBe("https://" + admin + "/founder-login?next=%2Fdashboard");
  expect(passed(await at(admin, "/founder-login"))).toBe(true);
  expect((await at(admin, "/api/leads")).status).toBe(401);
  // A person's link opened on the admin address goes to the user address.
  const own = await at(admin, "/result/tok?view=checkin");
  expect(own.headers.get("location")).toBe("https://" + user + "/result/tok?view=checkin");

  // Links made from the founder side point to the user address.
  expect(appBaseUrl("https://" + admin)).toBe("https://" + user);
  vi.stubEnv("ADMIN_HOST", "desk.example.org");
  expect((await at("desk.example.org", "/")).headers.get("location")).toBe("https://desk.example.org/dashboard");
  expect((await at(admin, "/dashboard")).status).toBe(404);

  // The Mac keeps both sides on one address.
  vi.stubEnv("VERCEL", "");
  expect(passed(await proxy(req("http://127.0.0.1:3417/", { headers: { host: "127.0.0.1:3417" } })))).toBe(true);
  expect((await proxy(req("http://127.0.0.1:3417/dashboard", { headers: { host: "127.0.0.1:3417" } }))).status).toBe(303);
});
