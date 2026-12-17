const icon = key => `<svg class="icon" aria-hidden="true"><use href="#i-${key}"/></svg>`;
const pad = n => String(n).padStart(2,'0');
const chapterOf = q => String(q.chapter || '第一章节');
const chapters = new Map();
let bookmarks = new Set();
try { bookmarks = new Set(JSON.parse(archiveStore.getItem('marxism-saved') || '[]')); } catch {}

function renderChapters() {
  const selector = $('#chapterSelect');
  const previous = selector.value;
  const groups = new Map();
  chapters.clear();
  for (const q of allQuestions()) {
    const group = chapterOf(q);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(q);
  }
  selector.replaceChildren();
  for (const [group, questions] of groups) {
    const [chapter, part] = group.split(' · ');
    const name = chapter.replace(/章节$/, '章');
    if (!chapters.has(name)) chapters.set(name, []);
    chapters.get(name).push({group, part, size:questions.length});
    selector.add(new Option(`${group} (${questions.length} 题)`,group));
  }
  if (groups.has(previous)) selector.value = previous;
  $('#chapterCount').textContent = chapters.size;
  $('#bankCount').textContent = allQuestions().length;
  $('#chapters').innerHTML = [...chapters].map(([name, groups],i) => {
    const count = groups.reduce((n,g)=>n+g.size,0);
    const many = groups.length > 1;
    return `<div class="chapter">
      <button class="chapter-name" ${many?'aria-expanded="false"':''}>
        <b>${pad(i+1)}</b>${escapeHtml(name)}<small>${count} 题</small>${many?icon('ChevronDown'):''}
      </button>
      <div class="groups" hidden>${many?groups.map(g=>`<button>${escapeHtml(g.part || g.group)}<small>${g.size} 题</small></button>`).join(''):''}</div>
    </div>`;
  }).join('');
  [...$('#chapters').children].forEach((el,i)=>{
    const groups = [...chapters.values()][i];
    const main = el.firstElementChild;
    const list = el.lastElementChild;
    main.onclick = () => {
      if(groups.length===1) return choose(groups[0].group);
      list.hidden = !list.hidden;
      main.setAttribute('aria-expanded', !list.hidden);
    };
    [...list.children].forEach((b,j)=>b.onclick=()=>choose(groups[j].group));
  });
}

function choose(group) {
  if ($('#chapterSelect').value!==group) {
    $('#chapterSelect').value = group;
    renderQuestions();
  }
  resumePractice();
}

const progressKey = 'marxism-progress-v1:';
let resumeIndex = -1;
function readProgress(key) {
  try { return JSON.parse(archiveStore.getItem(progressKey + key)); }
  catch { return null; }
}
function saveProgress() {
  const group = $('#chapterSelect').value;
  const rows = activeQuestions.map((q,i)=>[q.id,answers($('#questionList').children[i])]);
  try {
    archiveStore.setItem(progressKey+'group:'+group, JSON.stringify({
      rows, position:activeQuestions[resumeIndex]?.id, submitted:lastSubmitted
    }));
    archiveStore.setItem(progressKey+'last',JSON.stringify(group));
  } catch { showToast('进度保存失败，请检查浏览器存储设置。'); }
}
function resumePractice() {
  if (resumeIndex >= 0) jump(resumeIndex);
  else $('#practice').scrollIntoView();
}
function renderQuestions() {
  const group = $('#chapterSelect').value;
  $('#chooseGroup span').textContent = group.replace(/章节(?= · |$)/,'章');
  [...$('#chapters').children].forEach((el,i)=>{
    const groups = [...chapters.values()][i];
    const j = groups.findIndex(g=>g.group===group);
    el.classList.toggle('active',j>=0);
    if (groups.length>1) {
      el.firstElementChild.setAttribute('aria-expanded',j>=0);
      el.lastElementChild.hidden = j<0;
      [...el.lastElementChild.children].forEach((btn,k)=>btn.classList.toggle('current',k===j));
    }
  });
  activeQuestions = allQuestions().filter(q=>chapterOf(q)===group);
  $('#totalStat').textContent = activeQuestions.length;
  const draft = readProgress('group:'+group);
  const remaining = new Map(activeQuestions.map(q=>[q.id,q]));
  const saved = new Map(Array.isArray(draft?.rows) ? draft.rows : []);
  const ordered = [];
  for (const id of saved.keys()) {
    if (remaining.has(id)) ordered.push(remaining.get(id));
    remaining.delete(id);
  }
  activeQuestions = ordered.concat([...remaining.values()]);
  resumeIndex = activeQuestions.findIndex(q=>q.id===draft?.position);
  drawPaper(saved);
  if (draft?.submitted && !remaining.size && saved.size===ordered.length) markResults(true);
  if(initializingArchive)return;
  saveProgress();
}

function explanation(q) {
  return customQuestions.includes(q) ? escapeHtml(q.explanation) : q.explanation;
}

function bookmark(q) {
  const on = bookmarks.has(q.id);
  const title = on?'取消收藏':'收藏本题';
  return `<button class="bookmark" title="${title}" aria-label="${title}" aria-pressed="${on}">${icon('Bookmark')}</button>`;
}

function questionHTML(q,i) {
  const kind = q.type==='multiple'?'checkbox':'radio';
  return `<article class="question" id="q${i}" aria-labelledby="stem${i}">
    <div class="question-head">
      <b class="num">Q${pad(i+1)}</b><span class="type">${typeName[q.type]}</span>
      <span class="origin">${escapeHtml(chapterOf(q).replace('章节','章').replace('作业',''))}</span>
      ${bookmark(q)}
    </div>
    <p class="stem" id="stem${i}">${escapeHtml(q.stem)}</p>
    <div class="options">${q.options.map(([key,option])=>`
      <label class="option"><input type="${kind}" name="answer${i}" value="${escapeHtml(key)}">
        <b>${escapeHtml(key)}</b><span>${escapeHtml(option)}</span>${icon('Check')}
      </label>`).join('')}</div>
    <div class="result" hidden><strong class="answer-line"></strong><p>${explanation(q)}</p></div>
  </article>`;
}

function drawPaper(saved = new Map()) {
  lastSubmitted = false;
  $('#resultPanel').hidden = true;
  $('#questionList').innerHTML = activeQuestions.map(questionHTML).join('');
  $('#numbers').innerHTML = activeQuestions.map((q,i)=>`<button aria-label="第 ${i+1} 题">${pad(i+1)}</button>`).join('');
  activeQuestions.forEach((q,i)=>{
    const value = saved.get(q.id);
    if (value) $('#questionList').children[i].querySelectorAll('input').forEach(el=>el.checked=value.includes(el.value));
  });
  updateProgress();
}
function answers(card) {
  return [...card.querySelectorAll('input:checked')].map(n=>n.value).sort().join('');
}

function updateProgress() {
  let count=0;
  [...$('#questionList').children].forEach((card,i)=>{
    const done = !!card.querySelector('input:checked');
    if (done) count++;
    $('#numbers').children[i].classList.toggle('done',done);
    if (lastSubmitted) {
      card.querySelector('.result').hidden=true;
      card.querySelectorAll('.option').forEach(label=>label.classList.remove('correct','wrong'));
      $('#numbers').children[i].classList.remove('correct','wrong');
    }
  });
  lastSubmitted=false;
  $('#resultPanel').hidden=true;
  $('#answeredStat').textContent=count;
  $('#fill').style.width=count/activeQuestions.length*100+'%';
}

function jump(i) {
  $('#questionList').children[i].scrollIntoView({block:'start'});
}

function markResults(restoring = false) {
  if (lastSubmitted) return $('#resultPanel').scrollIntoView();
  const wrong=[];
  activeQuestions.forEach((q,i)=>{
    const card=$('#questionList').children[i];
    const your=answers(card);
    const ok=your===q.answer;
    if(!ok) wrong.push({q,your,i});
    $('#numbers').children[i].classList.add(ok?'correct':'wrong');
    card.querySelectorAll('.option').forEach(label=>{
      const input=label.querySelector('input');
      if(q.answer.includes(input.value)) label.classList.add('correct');
      else if(input.checked) label.classList.add('wrong');
    });
    card.querySelector('.answer-line').textContent=`标准答案：${answerText(q)}　你的答案：${your?answerText({...q,answer:your}):'未作答'}`;
    card.querySelector('.result').hidden=false;
  });
  const total=activeQuestions.length;
  const correct=total-wrong.length;
  $('#resultTitle').textContent=`正确率 ${Math.round(correct/total*100)}%`;
  $('#resultText').textContent=`共 ${total} 题，答对 ${correct} 题，答错 ${wrong.filter(x=>x.your).length} 题，未答 ${wrong.filter(x=>!x.your).length} 题`;
  $('#resultWrong').innerHTML=wrong.map(({q,your,i})=>`<button data-index="${i}">Q${pad(i+1)} · ${your?'答错':'未答'} · 答案 ${escapeHtml(answerText(q))}</button>`).join('');
  $('#resultPanel').hidden=false;
  lastSubmitted=true;
  if (restoring === true) return;
  saveProgress();
  saveHistory(wrong.filter(x=>x.your));
  $('#resultPanel').scrollIntoView();
}

function review(q,summary,meta) {
  return `<details><summary>${escapeHtml(summary)}<small>${escapeHtml(meta)}</small></summary>
    ${q?`<div>${q.options.map(([k,v])=>`<p>${escapeHtml(k)}. ${escapeHtml(v)}</p>`).join('')}
    <strong>标准答案：${escapeHtml(answerText(q))}</strong><p>${explanation(q)}</p></div>`:''}</details>`;
}

function renderHistory() {
  let list=[];
  try {list=JSON.parse(archiveStore.getItem(historyKey)||'[]');} catch {}
  const bank=new Map(allQuestions().map(q=>[q.id,q]));
  $('#historyList').innerHTML=list.map(x=>review(bank.get(x.id),x.stem,
    `你的答案：${x.your}　正确答案：${x.answer}　${x.time}`)).join('')||'<div class="empty">暂无历史错题</div>';
}

function renderSaved() {
  const saved=allQuestions().filter(q=>bookmarks.has(q.id));
  $('#savedCount').textContent=saved.length+' 题';
  $('#savedList').innerHTML=saved.map(q=>`<div>${review(q,q.stem,chapterOf(q))}${bookmark(q)}</div>`).join('')||'<div class="empty">暂无收藏题目</div>';
  $('#savedList').querySelectorAll('.bookmark').forEach((b,i)=>b.onclick=()=>toggleSaved(saved[i]));
}

function toggleSaved(q) {
  if(bookmarks.has(q.id)) bookmarks.delete(q.id);
  else bookmarks.add(q.id);
  try {archiveStore.setItem('marxism-saved',JSON.stringify([...bookmarks]));} catch {showToast('当前浏览器无法保存收藏。');}
  const i=activeQuestions.indexOf(q);
  if(i>=0) $('#questionList').children[i].querySelector('.bookmark').outerHTML=bookmark(q);
  if(!$('#saved').hidden) renderSaved();
}

function route() {
  const hash=location.hash;
  const view=['#wrong','#saved','#import'].includes(hash)?hash:'#practice';
  document.querySelectorAll('.view').forEach(el=>el.hidden=el!==$(view));
  document.querySelectorAll('nav a').forEach(a=>a.setAttribute('aria-current',a.hash===view?'page':'false'));
  if(view==='#saved') renderSaved();
  if(view==='#practice' && hash!=='#top' && resumeIndex>=0) resumePractice();
  else if(!hash || hash==='#top') window.scrollTo(0,0);
  else $(view).scrollIntoView();
}

loadData();
let initializingArchive=true;
renderChapters();
const lastGroup = readProgress('last');
if ([...$('#chapterSelect').options].some(o=>o.value===lastGroup)) $('#chapterSelect').value=lastGroup;
renderQuestions();
renderHistory();
initializingArchive=false;
$('#chapterSelect').onchange=()=>{
  renderQuestions();
  resumePractice();
};
$('#questionList').onchange=e=>{
  updateProgress();
  const card = e.target.closest('.question');
  if (card) resumeIndex = Number(card.id.slice(1));
  saveProgress();
};
const picker = $('#picker');
{
  const nativeDialog = typeof picker.showModal === 'function';
  const shade = document.createElement('div');
  shade.className = 'pickerShade';
  function closePicker() {
    if (nativeDialog) return picker.close();
    picker.removeAttribute('open');
    shade.remove();
    document.body.style.overflow = '';
    $('#chooseGroup').focus();
  }
  if (!nativeDialog) {
    picker.classList.add('legacy');
    picker.setAttribute('role','dialog');
    picker.setAttribute('aria-modal','true');
    shade.onclick = closePicker;
    picker.onkeydown = e => { if (e.key === 'Escape') closePicker(); };
  }
  const select = $('#chapterSelect');
  select.hidden = true;
  $('#chooseGroup').hidden = false;
  picker.querySelector('button').onclick = closePicker;
  picker.onclick = e => { if (e.target === picker) closePicker(); };
  $('#chooseGroup').onclick = () => {
    const units = $('#units'), sets = $('#sets');
    units.replaceChildren();
    let current;
    for (const [name, rows] of chapters) {
      const unit = document.createElement('button');
      unit.textContent = name;
      if (rows.some(row => row.group === select.value)) current = unit;
      unit.onclick = () => {
        for (const item of units.children) item.setAttribute('aria-pressed', item === unit);
        sets.replaceChildren();
        for (const {group, part, size} of rows) {
          const item = document.createElement('button');
          const count = document.createElement('small');
          item.textContent = part || '章节练习';
          count.textContent = size + ' 题';
          item.append(count);
          item.setAttribute('aria-current', group === select.value);
          item.onclick = () => {
            closePicker();
            if (select.value === group) return;
            select.value = group;
            select.dispatchEvent(new Event('change'));
          };
          sets.append(item);
        }
      };
      units.append(unit);
    }
    current = current || units.firstElementChild;
    current?.click();
    if (nativeDialog) picker.showModal();
    else {
      document.body.append(shade);
      document.body.style.overflow = 'hidden';
      picker.setAttribute('open','');
    }
    current?.focus();
  };
}
$('#questionList').onclick=e=>{
  const btn=e.target.closest('.bookmark');
  if(btn) toggleSaved(activeQuestions[Number(btn.closest('article').id.slice(1))]);
};
const sheet=$('#mobileSheet');
$('#jumpMenu').onclick=()=>{
  sheet.append($('#numbers'));
  sheet.showModal();
};
sheet.onclose=()=>$('.sheet').append($('#numbers'));
$('#numbers').onclick=e=>{
  if(!e.target.matches('button')) return;
  if(sheet.open) sheet.close();
  jump([...$('#numbers').children].indexOf(e.target));
};
$('#resultWrong').onclick=e=>{if(e.target.matches('button')) jump(Number(e.target.dataset.index));};
$('#submitBtn').onclick=$('#finish').onclick=markResults;
$('#resetBtn').onclick=()=>{
  if ($('#questionList input:checked') && !confirm('清空本组作答记录？历史错题会保留。')) return;
  resumeIndex=-1;
  drawPaper();
  saveProgress();
  $('#practice').scrollIntoView();
};
$('#shuffleBtn').onclick=()=>{
  for(let i=activeQuestions.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [activeQuestions[i],activeQuestions[j]]=[activeQuestions[j],activeQuestions[i]];
  }
  const saved = new Map(readProgress('group:'+$('#chapterSelect').value)?.rows || []);
  resumeIndex=-1;
  drawPaper(saved);
  saveProgress();
  $('#practice').scrollIntoView();
};
$('#clearHistoryBtn').onclick=()=>{
  if(confirm('确认清除本机的全部历史错题？')){archiveStore.removeItem(historyKey);renderHistory();}
};
$('#questionForm').onsubmit=saveNewQuestion;
$('#exportBtn').onclick=exportBank;
$('#importInput').onchange=importBank;
$('#copyRequestBtn').onclick=copyAnalysisRequest;
setupPhotos();
window.addEventListener('hashchange',route);
route();
