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
    document.documentElement.classList.toggle('still',paused);
    $('meta[name=theme-color]').content=light?'#f8f7f4':'#101011';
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
    const t=time*.00056;
    ctx.clearRect(0,0,w,h);
    const ink=ctx.createLinearGradient(w*.46,0,w,h*.35);
    ink.addColorStop(0,'#ae2735');
    ink.addColorStop(.48,light?'#cf3529':'#ff5644');
    ink.addColorStop(.78,light?'#b57429':'#ffcf87');
    ink.addColorStop(1,'#ce3730');
    ctx.strokeStyle=ink;
    const count=compact?54:105;
    const fold=.73+.04*Math.sin(t);
    for(let i=0;i<count;i++){
      const v=i/count;
      const crest=.19*Math.sin(t+v*3);
      ctx.beginPath();
      ctx.moveTo(w*.29,h*(1.2-v*.28));
      ctx.bezierCurveTo(w*.57,h*(1.1-v*1.6),w*(fold-.09),h*(.26+v*.6+crest),w*fold,h*(.54+v*.23+crest));
      ctx.bezierCurveTo(w*(fold+.13),h*(.92-v*.4+crest),w*.94,h*(-.5+v*1.38),w*1.08,h*(.3+v*.82));
      ctx.lineWidth=i%12===0?1.65:.82;
      ctx.globalAlpha=.46+.31*Math.cos(12*v-t*2);
      ctx.stroke();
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
    if(compact && !CSS.supports('mask-image','linear-gradient(black,transparent)')) {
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
