"""Deterministic, offline illustration plates for each night."""
import random, math
from pathlib import Path
for i,name in enumerate(['sky','overthinker','night_owl','snoozer','optimiser','chaotic_sleeper','im_fine']):
 r=random.Random(i+184)
 sky=['#302960','#373475','#433471','#345378','#3b3274','#2b415e','#54376c'][i]
 out=[f'''<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="920" viewBox="0 0 1200 920">
 <defs>
 <linearGradient id="s" x2="0" y2="1"><stop stop-color="#100e2c"/><stop offset=".46" stop-color="{sky}"/><stop offset=".7" stop-color="#9b7897"/><stop offset="1" stop-color="#19173e"/></linearGradient>
 <linearGradient id="w" x2="0" y2="1"><stop stop-color="#6d5e92"/><stop offset=".6" stop-color="#252455"/><stop offset="1" stop-color="#0c0a21"/></linearGradient>
 <radialGradient id="gl"><stop stop-color="#ffdfa1" stop-opacity=".53"/><stop offset=".41" stop-color="#e4b1a3" stop-opacity=".17"/><stop offset="1" stop-color="#a474bb" stop-opacity="0"/></radialGradient>
 <linearGradient id="m" x2=".2" y2="1"><stop stop-color="#fffae4"/><stop offset="1" stop-color="#efbf81"/></linearGradient>
 </defs><rect width="1200" height="920" fill="url(#s)"/>''']
 def put(s):out.append(s)
 x,y= (723,352) if i==0 else (610,354)
 put(f'<circle cx="{x}" cy="{y}" r="425" fill="url(#gl)"/>')
 for j in range(340):
  a,b=r.randrange(1200),r.randrange(610)
  if (a-x)**2+(b-y)**2<140**2:continue
  if j%22==0:put(f'<path fill="#fff0c2" transform="translate({a} {b}) scale({r.uniform(.4,1.1):.2f})" d="M0-11Q1-1 8 0Q1 1 0 11Q-1 1-8 0Q-1-1 0-11"/>')
  else:put(f'<circle cx="{a}" cy="{b}" r="{r.uniform(.4,1.7):.1f}" fill="#fff4d9" opacity="{r.uniform(.23,.9):.2f}"/>')
 for rad,op in [(178,.32),(234,.17),(241,.12),(315,.1)]:
  put(f'<circle cx="{x}" cy="{y}" r="{rad}" fill="none" stroke="#ffe8ba" opacity="{op}"/>')
 d=['M82-105A134 134 0 1 0 118 63A119 119 0 0 1 82-105','M0-134A134 134 0 1 0 1-134Z','M76-110A134 134 0 1 0 125 50A134 134 0 0 1 76-110','M-84-104A134 134 0 1 1 -128 40A120 120 0 0 0 -84-104','M0-134A134 134 0 1 1 0 134Z','M38-128A134 134 0 1 0 110 76A110 110 0 0 1 38-128','M-58-121A134 134 0 1 1 -125 48A98 98 0 0 0 -58-121'][i]
 put(f'<path transform="translate({x} {y}) rotate({[-14,0,20,5,18,-32,16][i]})" fill="url(#m)" d="{d}"/>')
 for j in range(5):
  a=x+r.choice([-1,1])*r.randint(130,315);b=r.randint(115,520)
  put(f'<path d="M{a} {b}l105 -56" stroke="#ffefc8" opacity=".4"/><circle cx="{a}" cy="{b}" r="2" fill="#ffefc8"/>')
 for j in range(3):
  points=[]
  for a in range(0,1201,8):
   b=535+j*52+int(49*math.sin(a/125+i+j)+28*math.sin(a/56+j)+r.uniform(-5,5))
   points.append(f'{a} {b}')
  put('<path d="M'+'L'.join(points)+'V750H0Z" fill="'+['#534777','#363268','#24224c'][j]+'"/>')
 put('<path fill="url(#w)" d="M0 665H1200V920H0Z"/>')
 for j in range(530):
  b=r.randrange(670,914);a=r.randrange(1200) if j%2 else int(r.gauss(x,(b-610)*.42))
  color='#ffda9a' if abs(a-x)<(b-600)*.53 else '#b0a6cb'
  put(f'<path d="M{a} {b}h{r.randrange(4,54)}" stroke="{color}" stroke-width="{r.choice([1,2,3])}" opacity="{(915-b)/260*r.random()*.8:.2f}"/>')
 put(f'<g transform="translate({x-120} 732)"><path d="M-52-10L46-10 29 0H-30Z" fill="#0d0c23"/><path d="M-5-103V-15H-44Q-12-60-5-103M0-76L34-15H0Z" fill="#ffdda2"/><path d="M-4 6L-22 53H18Z" fill="#edcb99" opacity=".14"/></g>')
 for side in [0,1]:
  put('<g transform="translate('+str(side*1200)+' 0) scale('+str(1-2*side)+' 1)" fill="#0c0a21">')
  for j in range(115):
   a=r.randrange(390);b=720+int(a*.43);h=r.randrange(35,260)*(1-a/430)
   put(f'<path transform="translate({a} {b}) scale({h/100:.2f})" d="M0-100L-9-61-4-64-14-40-7-45-21-16-10-19-24 2H24L10-19 21-16 7-45 14-40 4-64 9-61Z"/>')
  put('<path d="M0 700L510 920H0Z"/></g>')
 put('</svg>')
 Path('public/'+name+'.svg').write_text(''.join(out))
