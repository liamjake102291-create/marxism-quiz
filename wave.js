(() => {
  const canvas = $('#wave');
  const ctx = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let light = document.documentElement.dataset.theme === 'light';
  let paused = reduced.matches;
  try { paused ||= localStorage.getItem('marxism-motion')==='off'; } catch {}
  let w, h, visible=false, time=0, last=0, frame=0;

  function buttons() {
    for(const [id,label,key] of [
      ['#theme',light?'切换至深色':'切换至浅色',light?'Moon':'Sun'],
      ['#motion',paused?'开启动效':'暂停动效',paused?'AudioLines':'Pause']
    ]) {
      const b=$(id);
      b.title=label;
      b.setAttribute('aria-label',label);
      b.innerHTML=icon(key);
    }
    $('meta[name=theme-color]').content=light?'#f4f6f7':'#0b0d10';
  }
  function resize() {
    const ratio = Math.min(devicePixelRatio,2);
    w=canvas.clientWidth;
    h=canvas.clientHeight;
    canvas.width=w*ratio;
    canvas.height=h*ratio;
    ctx.setTransform(ratio,0,0,ratio,0,0);
    draw();
  }
  function draw() {
    if(!w || !h) return;
    const compact = w<=680;
    const start = w*.29;
    const width=w-start;
    const rows=compact?33:56;
    const cols=Math.ceil(width/(compact?4:5));
    const grad=ctx.createLinearGradient(start,0,w,0);
    const palette=light?['#007858','#008775','#619800','#639000']:['#00ddbf','#31f5da','#caff45','#81fb81'];
    [0,.31,.69,1].forEach((pos,i)=>grad.addColorStop(pos,palette[i]));
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle=ctx.strokeStyle=grad;
    ctx.lineWidth=.7;
    // A fine plotting grid behind the wave.
    const step=compact?40:56;
    ctx.beginPath();
    for(let x=w-step/2;x>start;x-=step){
      for(let y=h/2-step*3;y<h;y+=step){
        ctx.moveTo(x,y); ctx.lineTo(x+step,y);
        ctx.moveTo(x,y); ctx.lineTo(x,y+step);
      }
    }
    ctx.globalAlpha=.075;
    ctx.stroke();
    for(let x=w-step/2;x>start;x-=2*step){
      for(let y=h/2-step;y<h;y+=2*step){
        ctx.globalAlpha=.48;
        ctx.fillRect(x-3,y,7,1);
        ctx.fillRect(x,y-3,1,7);
      }
    }
    const t=time*.00065;
    ctx.globalCompositeOperation=light?'source-over':'lighter';
    for(let r=0;r<rows;r++){
      const v=r/(rows-1);
      const amp=.8+.2*Math.cos(5*v+t);
      const offset=.06*Math.sin(t*.83+v*3.7);
      const radius=.7+.45*Math.cos(v*8);
      const line=r%6===0;
      ctx.beginPath();
      for(let c=0;c<=cols;c++){
        const u=c/cols;
        const x=start+u*width;
        const peak=u-.635-.22*v-offset;
        const hill=u-.14-.25*v+.03*Math.cos(t+v);
        const y=h*(.67+.28*v-.53*amp*Math.exp(-peak*peak*51)
          -.31*Math.exp(-hill*hill*59)+.067*Math.sin(u*17-v*8+t)
          +.048*Math.sin(v*9+u*9-t));
        if(line) ctx.lineTo(x,y);
        else ctx.rect(x,y,radius*1.55,radius*1.55);
      }
      ctx.globalAlpha=line?.48:.43+.33*Math.cos(v*7+t*.6);
      if(line) ctx.stroke(); else ctx.fill();
    }
    // Keep the title and counts on an opaque, quiet field at any width.
    ctx.globalCompositeOperation='destination-in';
    const mask=ctx.createLinearGradient(0,0,w,0);
    const edge=compact?.52:Math.max(.29,Math.min(.5,.5-180/w));
    mask.addColorStop(edge,'transparent');
    mask.addColorStop(edge+.23,'black');
    ctx.globalAlpha=1;
    ctx.fillStyle=mask;
    ctx.fillRect(0,0,w,h);
    if(compact) {
      const fade=ctx.createLinearGradient(0,h*.56,0,h*.87);
      fade.addColorStop(0,'black');
      fade.addColorStop(1,'transparent');
      ctx.fillStyle=fade;
      ctx.fillRect(0,0,w,h);
    }
    ctx.globalCompositeOperation='source-over';
  }

  function animate(now) {
    const elapsed=now-last;
    if(elapsed>=40) {
      time+=Math.min(elapsed,80);
      last=now;
      draw();
    }
    frame=requestAnimationFrame(animate);
  }
  function sync() {
    cancelAnimationFrame(frame);
    if(visible && !document.hidden && !paused) frame=requestAnimationFrame(animate);
  }
  $('#theme').onclick=()=>{
    light=!light;
    document.documentElement.dataset.theme=light?'light':'dark';
    try{localStorage.setItem('marxism-theme',document.documentElement.dataset.theme);}catch{}
    buttons();
    draw();
  };
  $('#motion').onclick=()=>{
    paused=!paused;
    try{localStorage.setItem('marxism-motion',paused?'off':'on');}catch{}
    buttons();
    sync();
  };
  reduced.addEventListener('change',()=>{if(reduced.matches){paused=true;buttons();sync();}});
  buttons();
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();}).observe(canvas);
  document.addEventListener('visibilitychange',sync);
})();
