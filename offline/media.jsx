import {useEffect,useState} from 'react';
import {PRODUCTS} from '@/lib/domain/catalog';
export function MailView({id}){
 const [html,set]=useState('');
 useEffect(()=>{fetch('/api/inbox/'+id).then(r=>r.text()).then(set)},[id]);
 return <iframe title="Local welcome email" srcDoc={html} className="w-full rounded-xl border border-white/10" height={510}/>;
}
function draw(img,lead,arch,wide){
 const c=document.createElement('canvas');
 c.width=wide?1200:1080;c.height=wide?630:1350;
 const ctx=c.getContext('2d');
 ctx.fillStyle='#100e2c';ctx.fillRect(0,0,c.width,c.height);
 ctx.drawImage(img,wide?560:0,0,wide?820:1080,wide?630:828);
 function line(text,y,size,color='#fff6e7'){
  ctx.font=size+'px Georgia,serif';ctx.fillStyle=color;ctx.fillText(text,wide?42:65,y,wide?498:949);
 }
 const gold='#ffe1a6';
 line('S O O   R I C H',80,30,gold);
 line(lead.name.split(' ')[0]+' · Sleep score '+lead.sleepScore+'/100',wide?217:895,wide?27:36,gold);
 line(arch.name,wide?296:995,wide?54:85);
 line(arch.tagline,wide?358:1070,wide?23:38);
 line(lead.marketingPaused||lead.route==='city_waitlist'?'Take a quiet moment for yourself.':PRODUCTS[lead.bestFirstProduct]?.ritualLine||arch.ritualTip,wide?414:1134,wide?21:33);
 line('Take the sleep check · Soo Rich',wide?578:1285,wide?22:29,gold);
 return c.toDataURL('image/png');
}
export function OfflineCards({lead,arch}){
 const [pair,set]=useState([]);
 useEffect(()=>{let active=true;const img=new Image();img.onload=()=>{if(active)set([false,true].map(w=>draw(img,lead,arch,w)))};img.src=globalThis.art[arch.id];return ()=>{active=false}},[lead.publicToken,lead.marketingPaused,arch.id]);
 return <><img alt={arch.name} src={pair[0]||globalThis.art[arch.id]} className="w-full rounded-2xl"/><div className="flex gap-3">{pair.map((data,i)=><a key={i} href={data} className="soft" download={i?'preview.png':'story.png'}>{i?'Wide PNG':'Story PNG'}</a>)}</div></>;
}
