/** SVG renderer shared by the editor and export, in physical court metres. */
import {COURTS} from '../../domain/tactics/TacticsDocument.js';
const NS='http://www.w3.org/2000/svg';
function el(name,attrs={},text) {
  const node=document.createElementNS(NS,name);
  Object.entries(attrs).forEach(([k,v])=>node.setAttribute(k,String(v)));
  if(text!==undefined)node.textContent=text;
  return node;
}
function drawEnd(group,flip,length) {
  const layer=el('g',flip?{transform:'translate(15 '+length+') rotate(180)'}:{});
  const line={fill:'none',stroke:'#c2d4d8','stroke-width':'.035'};
  layer.append(el('rect',{x:5.05,y:0,width:4.9,height:5.8,...line}),
    el('circle',{cx:7.5,cy:5.8,r:1.8,...line}),
    el('path',{d:'M .9 0 V 2.99 A 6.75 6.75 0 0 0 14.1 2.99 V 0',...line}),
    el('path',{d:'M6.6 1.2 H8.4',stroke:'#f2f6f7','stroke-width':'.08'}),
    el('circle',{cx:7.5,cy:1.575,r:.225,fill:'none',stroke:'#fdad52','stroke-width':'.08'}));
  group.append(layer);
}
export function renderCourt(svg,courtName,frame,selectedId=null) {
  const {width,length}=COURTS[courtName];
  svg.replaceChildren();
  svg.setAttribute('viewBox','0 0 '+width+' '+length);
  svg.setAttribute('xmlns',NS);
  svg.append(el('rect',{width,height:length,fill:'#163b45'}));
  const layer=el('g');
  const line={fill:'none',stroke:'#c2d4d8','stroke-width':'.035'};
  layer.append(el('rect',{x:.05,y:.05,width:width-.1,height:length-.1,...line}));
  drawEnd(layer,false,length);
  if(courtName==='full'){
    drawEnd(layer,true,length);
    layer.append(el('path',{d:'M0 14 H15',...line}),el('circle',{cx:7.5,cy:14,r:1.8,...line}));
  } else layer.append(el('path',{d:'M5.7 14 A1.8 1.8 0 0 1 9.3 14',...line}));
  svg.append(layer);
  const defs=el('defs');
  const marker=el('marker',{id:'iqt-arrow',viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:5,markerHeight:5,orient:'auto-start-reverse'});
  marker.append(el('path',{d:'M 0 0 L 10 5 L 0 10 z',fill:'#f7da8a'})); defs.append(marker);svg.append(defs);
  for(const a of frame.marks) {
    const dx=a.to.x-a.from.x,dy=a.to.y-a.from.y,len=Math.hypot(dx,dy)||1;
    const attrs={fill:'none',stroke:'#f7da8a','stroke-width':'.09','stroke-linecap':'round'};
    if(a.type==='pass')attrs['stroke-dasharray']='.24 .16';
    if(a.type==='dribble'){
      const d=['M '+a.from.x+' '+a.from.y];
      for(let i=1;i<=12;i++){const t=i/12,osc=i===12?0:(i%2?.13:-.13);d.push('L '+(a.from.x+dx*t-dy/len*osc)+' '+(a.from.y+dy*t+dx/len*osc));}
      svg.append(el('path',{d:d.join(' '),...attrs,'marker-end':'url(#iqt-arrow)'}));
    }else{
      const path=el('path',{d:'M '+a.from.x+' '+a.from.y+' L '+a.to.x+' '+a.to.y,...attrs,...(a.type==='screen'?{}:{'marker-end':'url(#iqt-arrow)'})});
      svg.append(path);
      if(a.type==='screen')svg.append(el('path',{d:'M '+(a.to.x-dy/len*.28)+' '+(a.to.y+dx/len*.28)+' L '+(a.to.x+dy/len*.28)+' '+(a.to.y-dx/len*.28),...attrs}));
    }
  }
  for(const e of frame.entities) {
    const g=el('g',{'data-marker-id':e.id,transform:'translate('+e.x+' '+e.y+')',role:'presentation'});
    const colors={attacker:'#0bd5a6',defender:'#e87f88',ball:'#f5ad45',cone:'#f4d15d'};
    const r=e.type==='ball'?.16:.37;
    if(e.id===selectedId)g.append(el('circle',{r:r+.11,fill:'none',stroke:'#fff','stroke-width':'.06'}));
    g.append(el('circle',{r,fill:colors[e.type],stroke:'#17343b','stroke-width':'.035'}));
    if(e.label)g.append(el('text',{x:0,y:.12,'text-anchor':'middle','font-size':'.34','font-family':'system-ui','font-weight':'700',fill:'#0e2830','pointer-events':'none'},e.label));
    svg.append(g);
  }
}
export function getCourtPoint(svg,event,courtName) {
  const p=svg.createSVGPoint();p.x=event.clientX;p.y=event.clientY;
  const q=p.matrixTransform(svg.getScreenCTM().inverse());
  const c=COURTS[courtName];
  return {x:Math.max(0,Math.min(c.width,q.x)),y:Math.max(0,Math.min(c.length,q.y))};
}
