import {it,expect,vi,afterEach} from "vitest";
import {existsSync} from "node:fs";
import {connect,signIn,disconnect,routeJobs,selection,cloudCall} from "@/lib/ai/cloud";
import {allJobs} from "@/lib/ai/providers";

// Mock both CLI executables, including login. No browser or provider session is used.
const run = vi.hoisted(()=>vi.fn());
vi.mock("node:child_process",async (original)=>({
  ...await original<typeof import("node:child_process")>(),execFile:run,
}));
afterEach(()=>{disconnect();run.mockReset();vi.unstubAllEnvs()});
it.each(["codex","claude"] as const)("isolates %s account calls, keeps secrets out of arguments and returns to local",async(provider)=>{
  vi.stubEnv("OPENAI_API_KEY","fixture-never-send");
  const inputs:string[]=[];
  const out={ok:true,reason:"Connected"};
  run.mockImplementation((_bin,args,_opts,cb)=>{
    const r=args.includes("login")?"":JSON.stringify(provider==="codex"?out:{structured_output:out});
    return {stdin:{on:vi.fn(),end:(input:string)=>{inputs.push(input);cb(null,r)}}};
  });
  await signIn(provider);
  expect(run.mock.calls[0][1]).toEqual(provider==="codex"?["login"]:["auth","login"]);
  await connect(provider,undefined,"");
  expect(selection("intent",[provider])).toBe("ollama");
  routeJobs(allJobs(provider),80,.02);
  expect(selection("intent",[provider])).toBe(provider);
  expect(selection("intent",[])).toBe("ollama");
  const result=await cloudCall(provider,{system:"JSON only",prompt:"Private words. person@example.org 9898989898",format:{type:"object"}});
  expect(JSON.parse(result.text)).toEqual(out);
  const [bin,args,opts]=run.mock.calls[2];
  expect(bin.endsWith("/.local/bin/"+provider)).toBe(true);
  expect(args).toContain(provider==="codex"?"--ephemeral":"--no-session-persistence");
  expect(args).toContain(provider==="codex"?"read-only":"--restricted");
  expect(args.join(" ")).not.toContain("Private words");
  expect(opts.env).not.toHaveProperty("OPENAI_API_KEY");
  expect(existsSync(opts.cwd)).toBe(false);
  expect(inputs[2]).toContain("Private words. [email] [number]");
  disconnect(provider);
  expect(selection("intent",[provider])).toBe("ollama");
},30000);
