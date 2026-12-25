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
const mockGroup = '@mock-v1';
const mockPlan = [
  {type:'judge', total:10},
  {type:'single', total:20},
  {type:'multiple', total:20}
];
const retryGroup = '@retry-v1';
let mode = '#practice';
function progressGroup(view) {
  if (view==='#retry') return retryGroup;
  if (view==='#saved-practice') return '@saved-practice-v1';
  if (view==='#mock') return mockGroup;
  return $('#chapterSelect').value;
}

function shuffle(items) {
  for (let i=items.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [items[i],items[j]]=[items[j],items[i]];
  }
  return items;
}

const stemKey = q => q.stem.normalize('NFKC').replace(/[\s，。,.、()？?！!：:]/g,'');
function makeMockPaper() {
  const used = new Set();
  return mockPlan.flatMap(({type,total})=>{
    const part=[];
    for (const q of shuffle(baseQuestions.filter(q=>q.type===type))) {
      const key=stemKey(q);
      if (used.has(key)) continue;
      used.add(key);
      part.push(q);
      if (part.length===total) return part;
    }
    throw new Error('题库中不重复的题目不足，无法生成模拟卷。');
  });
}

function restoreMock(saved) {
  const bank = new Map(baseQuestions.map(q=>[q.id,q]));
  const paper = [...saved.keys()].map(id=>bank.get(id));
  if (paper.some(q=>!q) || new Set(paper.map(stemKey)).size!==paper.length) return null;
  let start=0;
  for (const {type,total} of mockPlan) {
    const part=paper.slice(start,start+total);
    if (part.length!==total || part.some(q=>q.type!==type)) return null;
    start+=total;
  }
  return start===paper.length ? paper : null;
}

for (const {type,total} of mockPlan) {
  const button=document.createElement('button');
  button.innerHTML=`${typeName[type]} <b>${total}</b>`;
  button.title='跳到'+typeName[type];
  button.onclick=()=>jump(activeQuestions.findIndex(q=>q.type===type));
  $('#mockTypes').append(button);
}

let resumeIndex = -1;
function readProgress(key) {
  try { return JSON.parse(archiveStore.getItem(progressKey + key)); }
  catch { return null; }
}
function saveProgress() {
  const group = progressGroup(mode);
  const rows = activeQuestions.map((q,i)=>[q.id,answers($('#questionList').children[i])]);
  try {
    archiveStore.setItem(progressKey+'group:'+group, JSON.stringify({
      rows, position:activeQuestions[resumeIndex]?.id, submitted:lastSubmitted
    }));
    if (mode==='#practice') archiveStore.setItem(progressKey+'last',JSON.stringify(group));
  } catch { showToast('进度保存失败，请检查浏览器存储设置。'); }
}
function resumePractice() {
  if (resumeIndex >= 0) jump(resumeIndex);
  else $('#practice').scrollIntoView();
}
function renderQuestions(view='#practice', fresh=false) {
  const retry=view==='#retry', mock=view==='#mock';
  const favorites=view==='#saved-practice';
  const draft = fresh ? null : readProgress('group:'+progressGroup(view));
  const saved = new Map(Array.isArray(draft?.rows) ? draft.rows : []);
  let restored=false;
  if (favorites) {
    activeQuestions=savedQuestions();
    if (!activeQuestions.length) { location.hash='#saved'; return; }
    if (draft?.submitted && (saved.size!==activeQuestions.length ||
        activeQuestions.some(q=>!saved.has(q.id)))) saved.clear();
    restored=saved.size===activeQuestions.length && activeQuestions.every(q=>saved.has(q.id));
  } else if (retry) {
    activeQuestions=retryQuestions();
    if (!activeQuestions.length) {
      location.hash='#wrong';
      return;
    }
  } else if (mock) {
    const previous=restoreMock(saved);
    try { activeQuestions=previous || makeMockPaper(); }
    catch (err) { showToast(err.message); location.hash='#practice'; return; }
    restored=!!previous;
    if (!restored) saved.clear();
  } else {
    restored=loadChapter(saved);
  }
  mode=view;
  $('#retryInfo').hidden=!(retry || favorites);
  $('#retryInfo strong').textContent=favorites?'收藏练习':'错题练习';
  $('#retryInfo a').href=favorites?'#saved':'#wrong';
  $('#retryInfo a').textContent=favorites?'返回我的收藏':'返回错题复盘';
  $('#retryNext').hidden=true;
  $('#practice').classList.remove('retry-complete');
  $('#resetBtn').hidden=false;
  $('#mockInfo').hidden=!mock;
  $('#chapterDirectory').hidden=mock || retry || favorites;
  $('#shuffleBtn').hidden=mock || retry || favorites;
  $('#resetBtn').title=mock?'重做本卷':'重新作答';
  $('#resetBtn').setAttribute('aria-label',$('#resetBtn').title);
  $('.actions a').hash=view;
  $('#totalStat').textContent=activeQuestions.length;
  resumeIndex=restored || !mock ? activeQuestions.findIndex(q=>q.id===draft?.position) : -1;
  drawPaper(saved);
  if (restored && draft?.submitted) markResults(true);
  if (!retry && (!initializingArchive || (mock && !restored))) saveProgress();
}

function loadChapter(saved) {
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
  const remaining = new Map(activeQuestions.map(q=>[q.id,q]));
  const ordered = [];
  for (const id of saved.keys()) {
    if (remaining.has(id)) ordered.push(remaining.get(id));
    remaining.delete(id);
  }
  activeQuestions = ordered.concat([...remaining.values()]);
  return !remaining.size && saved.size===ordered.length;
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

function placeNewPaper(submitted) {
  const target=$(submitted ? '.result-heading' : '#mockInfo .mock-title');
  if ($('#newPaper').parentElement===target) return;
  $('#newPaper span').textContent=submitted?'再来一套':'换一套';
  target.append($('#newPaper'));
}

function updateProgress() {
  placeNewPaper(false);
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
  const resolved=new Set();
  activeQuestions.forEach((q,i)=>{
    const card=$('#questionList').children[i];
    const your=answers(card);
    const ok=your===q.answer;
    if(!ok) wrong.push({q,your,i});
    else if(mode==='#retry') resolved.add(q.id);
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
  if (mode==='#mock') placeNewPaper(true);
  if (mode==='#saved-practice') {
    $('#retryNext').textContent='再练一次';
    $('#retryNext').hidden=false;
  }
  lastSubmitted=true;
  if (restoring === true) return;
  if (mode==='#retry') {
    // Leave unanswered entries (including their previous wrong answer) intact.
    if (!saveHistory(wrong.filter(x=>x.your),resolved)) {
      updateProgress();
      return;
    }
    try { archiveStore.removeItem(progressKey+'group:'+retryGroup); }
    catch { showToast('本次练习草稿未能清除，请检查存储设置。'); }
    const remaining=retryQuestions().length;
    $('#practice').classList.add('retry-complete');
    $('#questionList').querySelectorAll('input').forEach(input=>input.disabled=true);
    $('#resetBtn').hidden=true;
    $('#retryNext').textContent=remaining?'再练剩余 '+remaining+' 题':'返回错题复盘';
    $('#retryNext').hidden=false;
  } else {
    saveProgress();
    if (mode!=='#saved-practice') saveHistory(wrong.filter(x=>x.your));
  }
  $('#resultPanel').scrollIntoView();
}

function review(q,summary,meta) {
  return `<details><summary>${escapeHtml(summary)}<small>${escapeHtml(meta)}</small></summary>
    ${q?`<div>${q.options.map(([k,v])=>`<p>${escapeHtml(k)}. ${escapeHtml(v)}</p>`).join('')}
    <strong>标准答案：${escapeHtml(answerText(q))}</strong><p>${explanation(q)}</p></div>`:''}</details>`;
}

function historyRows() {
  try { return JSON.parse(archiveStore.getItem(historyKey)||'[]'); }
  catch { return []; }
}

function retryQuestions() {
  const bank=new Map(allQuestions().map(q=>[q.id,q]));
  return [...new Set(historyRows().map(row=>bank.get(row.id)).filter(Boolean))];
}

function renderHistory() {
  const list=historyRows();
  const bank=new Map(allQuestions().map(q=>[q.id,q]));
  const count=retryQuestions().length;
  $('#wrongCount').textContent=count+' 题';
  $('#retryStart').hidden=!count;
  $('#clearHistoryBtn').hidden=!list.length;
  $('#historyList').innerHTML=list.map(x=>review(bank.get(x.id),x.stem,
    `你的答案：${x.your}　正确答案：${x.answer}　${x.time}`)).join('')||'<div class="empty">暂无历史错题</div>';
}

function savedQuestions() {
  return allQuestions().filter(q=>bookmarks.has(q.id));
}

function renderSaved() {
  const saved=savedQuestions();
  $('#savedPracticeStart').hidden=!saved.length;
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
  const target=['#mock','#retry','#saved-practice'].includes(hash)?hash:view;
  if (view==='#practice' && (target!==mode || target==='#retry' || target==='#saved-practice')) renderQuestions(target);
  document.querySelectorAll('.view').forEach(el=>el.hidden=el!==$(view));
  const activeNav=target==='#retry'?'#wrong':target==='#saved-practice'?'#saved':target;
  document.querySelectorAll('nav a').forEach(a=>a.setAttribute('aria-current',a.hash===activeNav?'page':'false'));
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
if (location.hash!=='#retry') renderQuestions(location.hash==='#mock'?'#mock':'#practice');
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
$('.actions a').onclick=e=>{
  e.preventDefault();
  jump(0);
};
$('#newPaper').onclick=()=>{
  if (!lastSubmitted && $('#questionList input:checked') && !confirm('换一套模拟卷将替换本卷作答记录。历史错题和收藏会保留，确定换卷？')) return;
  renderQuestions('#mock',true);
  $('#practice').scrollIntoView();
};
$('#retryNext').onclick=()=>{
  if (mode==='#saved-practice') {
    renderQuestions(mode,true);
    $('#practice').scrollIntoView();
    return;
  }
  if (!retryQuestions().length) {
    location.hash='#wrong';
    return;
  }
  renderQuestions('#retry',true);
  $('#practice').scrollIntoView();
};
$('#resetBtn').onclick=()=>{
  const prompt=mode==='#mock'?'清空本卷作答并重做原题？历史错题和收藏会保留。':'清空本组作答记录？历史错题会保留。';
  if ($('#questionList input:checked') && !confirm(prompt)) return;
  resumeIndex=-1;
  drawPaper();
  saveProgress();
  $('#practice').scrollIntoView();
};
$('#shuffleBtn').onclick=()=>{
  shuffle(activeQuestions);
  const saved = new Map(readProgress('group:'+$('#chapterSelect').value)?.rows || []);
  resumeIndex=-1;
  drawPaper(saved);
  saveProgress();
  $('#practice').scrollIntoView();
};
$('#clearHistoryBtn').onclick=()=>{
  if(confirm('确认清除全部历史错题和错题练习进度？')){
    archiveStore.removeItem(historyKey);
    archiveStore.removeItem(progressKey+'group:'+retryGroup);
    renderHistory();
  }
};
$('#questionForm').onsubmit=saveNewQuestion;
$('#exportBtn').onclick=exportBank;
$('#importInput').onchange=importBank;
$('#copyRequestBtn').onclick=copyAnalysisRequest;
setupPhotos();
window.addEventListener('hashchange',route);
route();
