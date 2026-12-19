(() => {
  const engine = window.NatureEngine;
  if (!engine) return;
  const ctx = engine.layers.dirt.ctx;
  let strokes = [], current = null, dirty = false;
  const settings = { size: 160, opacity: 0.5, softness: 0.7, grain: 0.45, palette: 'soil' };
  const palettes = { soil: '#756044', sand: '#c6ae78', clay: '#9c6c4b', loam: '#4b4030' };
  const button = document.createElement('button'); button.className = 'tool-btn'; button.dataset.tool = 'dirt';
  button.innerHTML = '<svg class="tool-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 17q5-4 10 0t10 0M3 21h18M5 12h1m5-3h1m5 4h1"/></svg><span class="tool-label">Dirt</span>';
  button.setAttribute('aria-pressed', 'false'); button.title = 'Dirt and sand brush';
  document.getElementById('toolbar').insertBefore(button, document.querySelector('[data-tool="rock"]'));
  const panel = document.createElement('aside'); panel.className = 'properties'; panel.setAttribute('aria-hidden', 'true');
  panel.innerHTML = `<header class="panel-head"><span class="eyebrow">Ground detail</span><h2>Dirt & Sand</h2><p class="panel-sub">Soft banks, paths and earthy patches</p><button class="panel-close" aria-label="Close dirt properties">×</button></header><div class="panel-body"><section class="panel-section"><h3 class="section-title">Brush</h3>${[['size','Brush Size',30,600,10,160],['opacity','Coverage',5,100,5,50],['softness','Edge Softness',0,100,5,70],['grain','Grain Detail',0,100,5,45]].map(([key,label,min,max,step,value])=>`<div class="control"><div class="control-head"><label for="dirt-${key}">${label}</label><span id="dirt-${key}-value" class="value">${value}${key==='size'?' px':'%'}</span></div><input id="dirt-${key}" type="range" min="${min}" max="${max}" step="${step}" value="${value}"></div>`).join('')}<div class="control"><label for="dirt-palette">Material</label><select id="dirt-palette"><option value="soil">Earthy Soil</option><option value="sand">Warm Sand</option><option value="clay">Red Clay</option><option value="loam">Dark Loam</option></select></div></section><section class="panel-section"><div class="actions-grid"><button id="dirtUndo" class="action-btn">Undo Stroke</button><button id="dirtClear" class="action-btn">Clear Dirt</button></div><p class="pipeline-note">Paint beneath rocks, grass and trees to anchor them, or soften a stream bank.</p></section></div>`;
  document.getElementById('workspace').appendChild(panel);
  function open(value) { panel.classList.toggle('open', value); panel.setAttribute('aria-hidden', String(!value)); }
  button.onclick = () => { if (engine.activeToolId === 'dirt') open(!panel.classList.contains('open')); else { engine.setActiveTool('dirt'); open(true); } };
  panel.querySelector('.panel-close').onclick = () => open(false);
  engine.on('toolchange', () => { const active = engine.activeToolId === 'dirt'; button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active)); open(active); });
  for (const key of ['size','opacity','softness','grain']) document.getElementById(`dirt-${key}`).oninput = (event) => {
    const value = Number(event.target.value); settings[key] = key === 'size' ? value : value / 100;
    document.getElementById(`dirt-${key}-value`).textContent = `${value}${key==='size'?' px':'%'}`;
  };
  document.getElementById('dirt-palette').onchange = (event) => { settings.palette = event.target.value; delete settings.color; };
  function random(seed) { return () => { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; }; }
  function render() {
    ctx.clearRect(0,0,engine.width,engine.height);
    ctx.save(); ctx.beginPath(); ctx.rect(0,engine.groundY,engine.width,engine.height-engine.groundY); ctx.clip();
    const light=engine.getLighting();
    for (const stroke of [...strokes,...(current?[current]:[])]) {
      const rnd=random(stroke.seed),opts=stroke.settings;
      const color=engine.mixColor(light.shadowColor,opts.color || palettes[opts.palette],0.4+light.intensity*0.6);
      const stamp=(x,y)=>{
        const depth=Math.max(0,Math.min(1,(y-engine.groundY)/(engine.height-engine.groundY)));
        const rx=opts.size*(0.25+depth*0.75)*0.5,ry=rx*(0.3+depth*0.2);
        ctx.save();ctx.translate(x,y);ctx.scale(1,ry/rx);
        const gradient=ctx.createRadialGradient(0,0,rx*(1-opts.softness)*0.6,0,0,rx);
        gradient.addColorStop(0,engine.withAlpha(color,opts.opacity*0.18));gradient.addColorStop(1,engine.withAlpha(color,0));
        ctx.fillStyle=gradient;ctx.fillRect(-rx,-rx,rx*2,rx*2);ctx.restore();
        for(let i=0;i<opts.grain*18;i++){
          const angle=rnd()*Math.PI*2,r=Math.sqrt(rnd());
          ctx.fillStyle=engine.withAlpha(rnd()>.5?'#d9c49c':'#332d23',opts.opacity*0.2);
          ctx.fillRect(x+Math.cos(angle)*rx*r,y+Math.sin(angle)*ry*r,0.6+depth,0.4+depth*0.5);
        }
      };
      stroke.points.forEach((p,index)=>{const a=stroke.points[Math.max(0,index-1)];const dx=(p.x-a.x)*engine.width,dy=(p.y-a.y)*engine.height;
        const count=Math.max(1,Math.ceil(Math.hypot(dx,dy)/(opts.size*0.08)));
        for(let i=0;i<count;i++)stamp(a.x*engine.width+dx*i/count,a.y*engine.height+dy*i/count);
      });
    }
    ctx.restore();dirty=false;engine.notifyLayer('dirt');
  }
  function append(pos){if(!current)return;const last=current.points.at(-1);if(!last||Math.hypot(pos.x-last.x*engine.width,pos.y-last.y*engine.height)>4){current.points.push({x:pos.x/engine.width,y:pos.y/engine.height});dirty=true;}}
  engine.registerTool('dirt',{
    label:'Dirt',onPointerDown(pos,event){if(event.button!==0||pos.y<engine.groundY)return;current={seed:Math.floor(Math.random()*1e9),settings:{...settings},points:[]};append(pos);},onPointerMove:append,
    onPointerUp(pos,event){if(!current)return;if(event?.type!=='pointercancel'){if(pos)append(pos);strokes.push(current);}current=null;dirty=true;},
    onDeactivate(){if(current){strokes.push(current);current=null;dirty=true;}},onResize(){dirty=true;},onReset(){strokes=[];current=null;dirty=true;},
    serialize:()=>({settings:{...settings},strokes:JSON.parse(JSON.stringify(strokes))}),restore(data){Object.assign(settings,data.settings);strokes=data.strokes||[];current=null;render();},
    actions:{undo(){strokes.pop();dirty=true;},clear(){strokes=[];current=null;dirty=true;}},tick(){if(dirty)render();}
  });
  for(const [id,action] of [['dirtUndo','undo'],['dirtClear','clear']])document.getElementById(id).onclick=()=>{engine.getTool('dirt').actions[action]();engine.emit('scenecommit');};
  engine.on('skychange',()=>{dirty=true;});
  engine.on('paintingpalette',({colors})=>{settings.color=colors.soil;});
})();
