import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {FounderShell} from "@/components/FounderShell";
import Link from "next/link";

export default async function Docs({searchParams}:{searchParams:Promise<{demo?:string}>}){
  const demo=(await searchParams).demo==="1";
  const raw=await readFile(join(process.cwd(),"docs",demo?"demo-script.md":"write-up.md"),"utf8");
  return <FounderShell wide={false}>
    <nav aria-label="Briefing" className="flex gap-5 mb-8 text-sm">
      <Link aria-current={!demo?"page":undefined} className={!demo?"text-[#F3CD87] underline underline-offset-8":""} href="/docs">One-page write-up</Link>
      <Link aria-current={demo?"page":undefined} className={demo?"text-[#F3CD87] underline underline-offset-8":""} href="/docs?demo=1">Two-minute demo</Link>
    </nav>
    <article className="card-night rounded-3xl p-6 sm:p-10 max-w-3xl">
      {raw.trim().split("\n").slice(0,-1).map((line,i)=>line.startsWith("# ")?<h1 key={i} className="font-serif text-5xl mb-6">{line.slice(2)}</h1>:line.startsWith("## ")?<h2 className="font-serif text-3xl mt-7 mb-2 text-[#F8D89B]" key={i}>{line.slice(3)}</h2>:line?<p key={i} className="text-base text-[#DDD9EE] leading-relaxed mb-2">{line}</p>:null)}
    </article>
  </FounderShell>
}
