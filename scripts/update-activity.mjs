import { writeFile } from "node:fs/promises";

// Public calendar only. No personal access token or third-party image service.
function parseCalendar(html) {
  function attr(tag,key) { return tag.match(new RegExp(`(?:^|\\s)${key}="([^"]*)"`, 'i'))?.[1]; }
  const tooltip = new Map([...html.matchAll(/<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>([\s\S]*?)<\/tool-tip>/gi)].map(m=>[m[1],m[2].replace(/<[^>]*>/g,"").trim()]));
  const days = [...html.matchAll(/<td\b[^>]*\bdata-date="[^"]+"[^>]*>/gi)].map(m=>{
    const tag=m[0], date=attr(tag,"data-date"), level=Number(attr(tag,"data-level")), id=attr(tag,"id"), tip=tooltip.get(id);
    if(!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(level) || level<0 || level>4 || !tip) throw new Error("Unrecognized calendar day.");
    const n=tip.match(/^([\d,]+)\s+contributions?\s+on\b/i);
    const count=/^No contributions\s+on\b/i.test(tip)?0:n?Number(n[1].replace(/,/g,"")):NaN;
    if(!Number.isSafeInteger(count)||count<0||(count===0)!==(level===0)) throw new Error("Unrecognized calendar tooltip.");
    return {date,level,count};
  }).sort((a,b)=>a.date.localeCompare(b.date));
  if(days.length<350||days.length>380) throw new Error(`Unexpected calendar size: ${days.length}`);
  for(let i=1;i<days.length;i++) if(Date.parse(days[i].date)-Date.parse(days[i-1].date)!==86400000) throw new Error("Missing or repeated date.");
  const printed=html.match(/id="js-contribution-activity-description"[^>]*>\s*([\d,]+)\s+contributions?/i);
  if(!printed) throw new Error("Contribution total not found.");
  const total=days.reduce((a,b)=>a+b.count,0);
  if(total!==Number(printed[1].replace(/,/g,""))) throw new Error("Calendar total is inconsistent with GitHub's summary.");
  return days;
}

function renderCalendar(days) {
 const colors=['#142e4e','#22568a','#218ac4','#53dafa','#ffc449']
 const offset=new Date(days[0].date).getUTCDay()
 const cells=days.map((d,i)=>({...d,x:85+19*Math.floor((offset+i)/7),y:62+17*((offset+i)%7)}))
 // A fixed-speed sweep in each direction keeps a full year as fast as a quiet one.
 const columns=new Map()
 for(const cell of cells){
   if(!cell.count) continue
   if(!columns.has(cell.x)) columns.set(cell.x,[])
   columns.get(cell.x).push(cell)
 }
 const total=days.reduce((a,d)=>a+d.count,0)
 const left=85, right=Math.max(1075,cells.at(-1).x)
 const sweep=3.1, turn=.2, duration=+(2*sweep+turn+1.2).toFixed(2)
 const positions=[left,right,right,left,left]
 const times=[0,sweep/duration,(sweep+turn)/duration,(2*sweep+turn)/duration,1]
 let effects=''
 for(const [x,active] of columns){
   const column=(x-left)/19
   const progress=(x-left)/(right-left)
   // Vary the row by week. Near the turnaround, leave room between impacts.
   const first=(column*3+Math.floor(column/5))%active.length
   const shots=[[active[first],sweep*progress]]
   if(active.length>1){
     const second=(first+Math.ceil(active.length/2))%active.length
     shots.push([active[second],turn+sweep*(2-progress)])
   }
   for(const [target,t] of shots){
     const {y}=target
     const anim=(attr,values,keys)=>`<animate attributeName="${attr}" values="${values}" keyTimes="${keys.map((k,i)=>i===0?0:i===keys.length-1?1:+((t+k)/duration).toFixed(6)).join(';')}" dur="${duration}s" repeatCount="indefinite"/>`
     // Times are relative to arrival. Impact at 150 ms, then ease the cell back in.
     target.hit=anim('opacity','1;1;0;0;1;1',[0,.15,.21,.53,1.18,duration-t])
       .replace('<animate ', '<animate calcMode="spline" keySplines="0 0 1 1;0.4 0 1 1;0 0 1 1;0.42 0 0.58 1;0 0 1 1" ')
     effects+=`<g transform="translate(${x} 0)">
     <rect x="-1.5" y="188" width="3" height="10" rx="1.5" fill="#c6faff" opacity="0">
     ${anim('opacity','0;0;1;1;0;0',[-t,.012,.022,.15,.16,duration-t])}
     ${anim('y',`188;188;${y-4};${y-4}`,[-t,.012,.15,duration-t])}</rect>
     <circle cy="${y}" r="0" stroke="#fff1aa" stroke-width="2" fill="none" opacity="0">
     ${anim('r','0;0;11;11',[-t,.15,.37,duration-t])}
     ${anim('opacity','0;0;1;0;0',[-t,.14,.16,.37,duration-t])}</circle></g>`
   }
 }
 return `<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="268" viewBox="0 0 1120 268" font-family="Consolas,monospace" font-size="14" fill="#a5c9e8">
 <title>${total} visible contributions through ${days.at(-1).date}</title>
 <defs><pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" stroke="#193956" fill="none"/></pattern></defs>
 <rect x="1" y="1" width="1118" height="266" rx="10" stroke="#326c98" fill="#081b32"/>
 <rect x="5" y="5" width="1110" height="258" fill="url(#grid)"/>
 <rect x="22" y="13" width="148" height="26" rx="4" fill="#55d9f6"/>
 <text x="96" y="31" text-anchor="middle" fill="#081b32" font-weight="bold">SPACE SHOOTER</text>
 <text x="1092" y="31" text-anchor="end">@pejhvaman · ${days[0].date} — ${days.at(-1).date}</text>
 <text x="25" y="84">MON</text><text x="25" y="118">WED</text><text x="25" y="152">FRI</text>
 ${cells.map(d=>`<rect x="${d.x-8}" y="${d.y-7}" width="16" height="14" rx="2" fill="${colors[d.level]}"><title>${d.date}: ${d.count}</title>${d.hit||''}</rect>`).join('\n')}
 <path d="M25 206H1095" stroke="#34658b" stroke-dasharray="4 6"/>
 ${effects}
 <g transform="translate(85 0)">
 <animateTransform attributeName="transform" type="translate" values="${positions.map(x=>x+' 0').join(';')}" keyTimes="${times.join(';')}" dur="${duration}s" repeatCount="indefinite"/>
 <path d="M0 188L20 219L6 215L0 219L-6 215L-20 219Z" stroke="#59dcff" stroke-width="2" fill="#0b3451"/>
 <circle cy="206" r="4" fill="#61e2ff"/>
 <path d="M-4 221L0 230L4 221" fill="#ffca59"><animate attributeName="opacity" values=".4;1;.4" dur=".45s" repeatCount="indefinite"/></path></g>
 <text x="25" y="251" fill="#75deff">${total} CONTRIBUTIONS · ${cells.filter(d=>d.count).length} ACTIVE DAYS</text>
 <text x="905" y="251">LESS</text>${colors.map((c,i)=>`<rect x="${952+i*18}" y="239" width="14" height="14" rx="2" fill="${c}"/>`).join('')}<text x="1050" y="251">MORE</text></svg>`
}
const response = await fetch("https://github.com/users/pejhvaman/contributions", {
  headers: {
    "Accept": "text/html",
    "Accept-Language": "en-US,en;q=0.9",
    "User-Agent": "pejhvaman-profile-activity-refresh/1.0"
  },
  signal: AbortSignal.timeout(20000)
});
if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}.`);
const days = parseCalendar(await response.text());
const svg = renderCalendar(days);
await writeFile(new URL("../assets/github-activity.svg", import.meta.url), svg + "\n", "utf8");
console.log(`Rendered ${days.length} verified calendar days through ${days.at(-1).date}.`);
