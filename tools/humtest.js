// Test bench for the hum detector: makes realistic synthetic hums (scoops, vibrato, off-key singer,
// per-note wobble, breath noise) and checks how many notes and intervals come back right.
// Run in the browser console on the app page:  (await import('/tools/humtest.js')).run()
function rngf(s){return()=>{s=(s+0x6d2b79f5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}
const MAJ=[0,2,4,5,7,9,11], MIN=[0,2,3,5,7,8,10];
export function makeHum(seed, detuneRange=[0.1,0.3], opts={}){
  const R=rngf(seed); const sr=48000; const tonic=Math.floor(R()*12); const sc=R()<0.5?MAJ:MIN; const base=60+tonic-12*(tonic>5);
  const detune=(R()<0.5?-1:1)*(detuneRange[0]+R()*(detuneRange[1]-detuneRange[0]));
  const vibDepth=(opts.vib ?? 1)*(0.2+R()*0.4); const breath=0.004+R()*0.01;
  let deg=0; const plan=[]; let t=0.15;
  const n=6+Math.floor(R()*6);
  for(let i=0;i<n;i++){ deg=Math.max(-3,Math.min(9,deg+[-2,-1,-1,1,1,2,0,3,-3][Math.floor(R()*9)])); const oct=Math.floor(deg/7); const m=base+sc[((deg%7)+7)%7]+12*oct; const d=[0.2,0.3,0.45,0.6,0.9][Math.floor(R()*5)]; const gap=R()<0.45?0:0.03+R()*0.08; plan.push({m,s:t,d}); t+=d+gap; }
  const x=new Float32Array(Math.ceil((t+0.3)*sr)); let ph=0;
  plan.forEach((p,i)=>{ const err=(R()-0.5)*0.3; const prev=plan[i-1]; const legato=prev&&Math.abs(prev.s+prev.d-p.s)<1e-6; const i0=Math.round(p.s*sr), N=Math.round(p.d*sr);
    const scoopFrom = legato? (prev.m-p.m) : -(0.8+R()*1.2); const scoopT=0.05+R()*0.07; const amp=0.15+R()*0.25;
    for(let k=0;k<N;k++){ const tt=k/sr; const scoop= tt<scoopT ? scoopFrom*(1-tt/scoopT)*(1-tt/scoopT) : 0; const vib= tt>0.15 ? vibDepth*Math.sin(2*Math.PI*5.5*tt) : 0;
      const f=440*Math.pow(2,(p.m+detune+err+scoop+vib-69)/12); ph+=2*Math.PI*f/sr;
      const env=Math.min(1,tt/(legato?0.005:0.03))*Math.min(1,(p.d-tt)/(legato?0.005:0.04))*(1-0.15*Math.sin(tt*3));
      x[i0+k]+=amp*env*(Math.sin(ph)+0.35*Math.sin(2*ph)+0.15*Math.sin(3*ph)+0.05*Math.sin(5*ph)); } });
  for(let i=0;i<x.length;i++) x[i]+=(R()-0.5)*breath;
  return {x,sr,plan,tonic,minor:sc===MIN,detune};
}
export function score(det, h){
  let hit=0, ok=0, n=0; const used=new Set(); let pd=null, pt=null;
  h.plan.forEach(p=>{ const j=det.findIndex((d,idx)=>!used.has(idx)&&Math.abs(d.start-p.s)<0.09); if(j<0){pd=null;return;} used.add(j); hit++;
    const m=Math.round(det[j].midi);
    if(pd!=null){ n++; if(m-pd===p.m-pt) ok++; }
    pd=m; pt=p.m; });
  return {hit, total:h.plan.length, ok, n, extra:det.length-used.size};
}
export async function run(detectors, count=40){
  const out={};
  for (const [label, range, opts] of [['in tune-ish (10-30c)',[0.1,0.3],{}],['badly off (35-48c)',[0.35,0.48],{}],['no vibrato',[0.1,0.3],{vib:0}],['heavy vibrato',[0.1,0.3],{vib:2}]]) {
    out[label]={};
    for (const [name, fn] of Object.entries(detectors)) {
      const a={hit:0,total:0,ok:0,n:0,extra:0};
      for(let s=1;s<=count;s++){ const h=makeHum(s*101+7,range,opts); const r=score(fn(h.x,h.sr),h); for(const k in a) a[k]+=r[k]; }
      out[label][name]=`found ${Math.round(100*a.hit/a.total)}%, intervals right ${Math.round(100*a.ok/a.n)}%, extra ${a.extra}`;
    }
  }
  return out;
}
