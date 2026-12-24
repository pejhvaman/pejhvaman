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
  const num=n=>n.toLocaleString("en-US");
  const short=d=>new Date(d+"T00:00:00Z").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"});
  const month=d=>new Date(d+"T00:00:00Z").toLocaleDateString("en-US",{month:"short",timeZone:"UTC"});
  const total=days.reduce((s,d)=>s+d.count,0), active=days.filter(d=>d.count>0).length;
  let run=0,longest=0;
  for(const d of days){run=d.count>0?run+1:0;longest=Math.max(longest,run);}
  const recent=days.slice(-30), recentTotal=recent.reduce((s,d)=>s+d.count,0), last=days.at(-1).date;
  const colors=["#182b38","#185b5d","#218d89","#24b7a5","#62e5cd"];
  const firstMs=Date.parse(days[0].date), firstDow=new Date(firstMs).getUTCDay(), origin=firstMs-firstDow*86400000;
  const x0=102,y0=215,pitch=18,cell=14.5;
  const weeks=days.map(d=>Math.floor((Date.parse(d.date)-origin)/604800000));
  if(Math.max(...weeks)>53) throw new Error("Calendar wider than available layout.");
  const rects=days.map((d,i)=>`<rect x="${x0+weeks[i]*pitch}" y="${y0+new Date(d.date+"T00:00:00Z").getUTCDay()*pitch}" width="${cell}" height="${cell}" rx="3" fill="${colors[d.level]}"><title>${d.date}: ${num(d.count)} contribution${d.count===1?"":"s"}</title></rect>`).join("\n");
  const monthStarts=[]; let previous="";
  for(let i=0;i<days.length;i++){const m=days[i].date.slice(0,7);if(m!==previous){monthStarts.push({week:weeks[i],date:days[i].date});previous=m;}}
  const months=monthStarts.filter((m,i)=>i!==0||monthStarts.length===1||monthStarts[1].week-m.week>=2).map(m=>`<text x="${x0+m.week*pitch}" y="205">${month(m.date)}</text>`);
  const stat=(x,label,value,caption)=>`<g transform="translate(${x} 82)">
    <rect width="247" height="85" rx="9" fill="#10232f" stroke="#304958"/>
    <text x="15" y="21" font-family="Consolas,monospace" font-size="12" font-weight="bold" letter-spacing="1" fill="#91abbb">${label}</text>
    <text x="15" y="55" font-family="Arial,Helvetica,sans-serif" font-weight="bold" font-size="31" fill="#eaf7f7">${value}</text>
    <text x="15" y="72" font-family="Arial,Helvetica,sans-serif" font-size="11" fill="#80a1b0">${caption}</text>
  </g>`;
  const recentMax=Math.max(1,...recent.map(d=>d.count)), bars=recent.map((d,i)=>{const ht=d.count===0?2:Math.max(3,30*d.count/recentMax);return `<rect x="${940+i*3.8}" y="${143-ht}" width="2.7" height="${ht}" rx="1" fill="${d.count?colors[d.level]:colors[0]}"><title>${d.date}: ${d.count}</title></rect>`}).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="390" viewBox="0 0 1120 390" role="img" aria-labelledby="title description">
  <title id="title">GitHub contribution activity</title>
  <desc id="description">${num(total)} visible contributions on ${num(active)} active days, longest streak ${num(longest)} days, ${num(recentTotal)} contributions in the last 30 days. Calendar from ${short(days[0].date)} to ${short(last)}.</desc>
  <defs>
    <linearGradient id="bg" x1="0" x2="1" y1="0" y2="1"><stop stop-color="#0b1722"/><stop offset="1" stop-color="#122331"/></linearGradient>
    <linearGradient id="accent"><stop stop-color="#42dcc7"/><stop offset="1" stop-color="#3987cb"/></linearGradient>
  </defs>
  <rect x="1" y="1" width="1118" height="388" rx="16" stroke="#365268" fill="url(#bg)"/>
  <rect x="2" y="2" width="1116" height="4" rx="2" fill="url(#accent)"/>
  <g font-family="Arial,Helvetica,sans-serif">
    <text x="40" y="43" fill="#f3f8fa" font-size="26" font-weight="bold">Contribution activity</text>
    <text x="40" y="64" fill="#95aebf" font-size="14">Publicly visible GitHub profile calendar</text>
    <text x="1080" y="38" text-anchor="end" fill="#51e1ca" font-size="12" font-family="Consolas, monospace" font-weight="bold">GITHUB DATA</text>
    <text x="1080" y="60" text-anchor="end" fill="#94acba" font-size="12">Through ${short(last)}</text>
  </g>
  ${stat(40,"CONTRIBUTIONS",num(total),"Visible in this calendar")}
  ${stat(304,"ACTIVE DAYS",num(active),"Days with contributions")}
  ${stat(568,"LONGEST STREAK",num(longest)+"d","Consecutive active days")}
  ${stat(832,"LAST 30 DAYS",num(recentTotal),"Recent contributions")}
  ${bars}
  <text x="40" y="190" font-family="Arial,Helvetica,sans-serif" font-weight="bold" font-size="14" fill="#c5dae0">Contribution calendar</text>
  <g font-family="Consolas,monospace" font-size="12" fill="#95acba">${months.join("")}
    <text x="51" y="${y0+pitch+11}">Mon</text>
    <text x="51" y="${y0+3*pitch+11}">Wed</text>
    <text x="51" y="${y0+5*pitch+11}">Fri</text>
  </g>
  ${rects}
  <line x1="40" y1="349" x2="1080" y2="349" stroke="#304958"/>
  <text x="40" y="373" fill="#91aebc" font-family="Arial,Helvetica,sans-serif" font-size="13">${short(days[0].date)} — ${short(last)}</text>
  <g transform="translate(837 358)" font-family="Arial,Helvetica,sans-serif" font-size="12" fill="#95acba">
    <text x="0" y="12">Less</text>
    ${colors.map((c,i)=>`<rect x="${36+i*20}" width="15" height="15" rx="3" fill="${c}"/>`).join("")}
    <text x="142" y="12">More</text>
  </g>
</svg>`;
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
