'use strict';

window.createFingerWriting = function ({
  view,setButtons,selectTab,loadDict,sets,esc,shuffle,plural,toast,HanziWriter,data
}) {
  const {strokes:strokeData,vocabulary}=data;
  const queueKey = 'nh2:finger-writing:blitz';
  const maxBlitz = 10;
  const paperSize = 320;
  let search = '';
  let selectedCard = null;
  let target = null;
  let guide = null;
  let blitz = null;

  const sign = text => '<span class="hz" lang="zh-Hans">' + esc(text) + '</span>';
  const button = (label, id, css = '', disabled = false) =>
    '<button class="btn ' + css + '" id="' + id + '" type="button"' + (disabled ? ' disabled' : '') + '>' + label + '</button>';
  const on = (id, handler) => document.getElementById(id).addEventListener('click',handler);
  const characters = word => word.match(/\p{Script=Han}/gu) || [];
  const fold = text => String(text || '').normalize('NFD').replace(/[\u0300\u0301\u0304\u030c]/g,'')
    .normalize('NFC').toLowerCase().trim();
  const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
  const foldPinyin = text => fold(text).replace(/[\s’']/gu,'').replace(/ü/g,'v');
  let saved = (loadDict(queueKey) || []).map(keepWordCue);

  function keepWordCue(entry) {
    const candidates = vocabulary.filter(card=>card.hz.includes(entry.hz));
    const originals = Object.values(sets).flatMap(set=>set.phrases);
    const original = originals.find(([ru,hz])=>ru===entry.ru && characters(hz)[entry.index]===entry.hz);
    const phrase = original ? characters(original[1]).join('') : '';
    const exact = candidates.find(card=>card.ru===entry.ru && card.hz[entry.index]===entry.hz);
    if (exact) return {...entry,total:exact.hz.length};
    const matches = candidates.flatMap(card=>
      Array.from(card.hz,(hz,index)=>({card,hz,index})).filter(item=>
        item.hz===entry.hz && entry.index>=item.index && phrase.startsWith(card.hz,entry.index-item.index)));
    matches.sort((a,b)=>b.card.hz.length-a.card.hz.length);
    const word = matches[0]?.card || candidates[0];
    return word ? {hz:entry.hz,ru:word.ru,total:word.hz.length,index:matches[0]?.index ?? word.hz.indexOf(entry.hz)} : entry;
  }


  function dispose() {
    if (guide) {
      guide.cancelQuiz();
      guide.pauseAnimation();
      guide = null;
    }
  }

  function render(html) {
    dispose();
    selectTab('write');
    setButtons.hidden = true;
    view.innerHTML = html;
    window.scrollTo(0,0);
  }

  function show() {
    selectedCard = target = blitz = null;
    const selected = saved.map(({hz},index) => '<button type="button" class="pw-tag hz" data-drop="' +
      index + '" aria-label="Убрать ' + esc(hz) + ' из блица"><span lang="zh-Hans">' + esc(hz) +
      '</span><span aria-hidden="true">×</span></button>').join('');
    render('<section class="card pw-library"><h1>Письмо пальцем</h1>' +
      '<p class="note">Найди слово и выбери иероглиф, который хочешь потренировать.</p>' +
      '<div class="field"><label for="pw-search">Поиск по иероглифам, переводу или пиньиню</label>' +
      '<input id="pw-search" type="search" autocomplete="off" value="' + esc(search) + '"></div>' +
      '<div class="pw-queue"><div class="pw-queue-title"><strong>Мой блиц</strong><span>' + saved.length + ' из ' + maxBlitz + '</span></div>' +
      (selected ? '<div class="pw-tags">' + selected + '</div>' : '<p class="note">Отмечай иероглифы после тренировки.</p>') +
      button('Начать блиц','pw-blitz','primary',saved.length < 2) +
      (saved.length === 1 ? '<p class="note">Добавь ещё хотя бы один иероглиф.</p>' : '') +
      '</div><p class="note" id="pw-count" aria-live="polite"></p>' +
      '<div id="pw-results" class="pw-results" aria-label="Слова для письма"></div></section>');
    const field = document.getElementById('pw-search');
    field.addEventListener('input',e=>{ search=e.currentTarget.value; renderResults(); });
    renderResults();
    on('pw-blitz',()=>startBlitz(saved));
    view.querySelectorAll('[data-drop]').forEach(control=>control.onclick=()=>{
      saved.splice(Number(control.dataset.drop),1);
      saveQueue();
      show();
    });
  }

  function renderResults() {
    const query = fold(search);
    const pinyinQuery = foldPinyin(search);
    const cards = vocabulary.filter(card=>
      fold(card.hz).includes(query) || fold(card.ru).includes(query) ||
      (pinyinQuery && foldPinyin(card.py).includes(pinyinQuery)));
    document.getElementById('pw-count').textContent = cards.length + ' ' + plural(cards.length,'слово','слова','слов');
    const results=document.getElementById('pw-results');
    results.innerHTML=cards.length ? cards.map((card,index)=>
      '<button class="pw-result" data-card="' + index + '" type="button"><span>' +
      sign(card.hz) + '<small>' + esc(card.py) + '</small></span><strong>' +
      esc(card.ru) + '</strong></button>').join('') : '<p class="note">Слова по этому запросу не найдены.</p>';
    results.onclick=e=>{
      const row=e.target.closest('[data-card]');
      if (row) chooseCard(cards[Number(row.dataset.card)]);
    };
  }

  function chooseCard(card) {
    selectedCard=card;
    const chars=characters(card.hz);
    render('<section class="card pw-practice">' + button('К списку','pw-list','small') +
      '<h1>' + esc(card.ru) + '</h1><div class="pw-word">' + sign(card.hz) +
      '<div class="note">' + esc(card.py) + '</div></div>' +
      '<p class="note">Какой иероглиф будем писать?</p><div class="pw-characters">' +
      chars.map((hz,index)=> '<button class="btn pw-character hz" type="button" data-character="' + index + '"' +
        (strokeData[hz] ? '' : ' disabled') + '><span lang="zh-Hans">' + esc(hz) + '</span>' +
        (saved.some(item=>item.hz===hz) ? '<small aria-label="В блице">✓</small>' : '') + '</button>').join('') +
      '</div>' + (chars.some(hz=>!strokeData[hz]) ? '<p class="note">Серые иероглифы пока без данных о порядке черт.</p>' : '') +
      '</section>');
    on('pw-list',show);
    view.querySelectorAll('[data-character]').forEach(control=>control.onclick=()=>{
      const index=Number(control.dataset.character);
      target={hz:chars[index],ru:card.ru,index,total:chars.length};
      showGuide();
    });
  }

  function cue() {
    return '<strong class="pw-cue">' + esc(target.ru) + '</strong>' +
      (target.total > 1 ? '<p class="note">Иероглиф ' + (target.index+1) + ' из ' + target.total + ' в слове</p>' : '');
  }

  function showGuide() {
    render('<section class="card pw-practice">' + button('К слову','pw-back','small') +
      '<h1>Тренировка по чертам</h1>' + cue() +
      '<div id="pw-guide" class="pw-paper pw-guided" aria-label="Поле для обводки"></div>' +
      '<p class="note pw-guidance" id="pw-guide-status" aria-live="polite">Обводи черты по порядку.</p>' +
      '<div class="actions">' + button('Показать порядок','pw-play') +
      button('Написать по памяти','pw-memory','primary') + '</div></section>');
    on('pw-back',()=>chooseCard(selectedCard));
    on('pw-memory',showPaper);
    const mount=document.getElementById('pw-guide');
    const side=Math.floor(mount.clientWidth);
    guide=HanziWriter.create(mount,target.hz,{
      width:side,height:side,padding:side*.1,showCharacter:false,showOutline:true,
      strokeColor:getComputedStyle(view).getPropertyValue('--ink').trim(),
      outlineColor:getComputedStyle(view).getPropertyValue('--line').trim(),
      drawingWidth:5,highlightColor:'#7085ed',showHintAfterMisses:2,delayBetweenStrokes:170,
      charDataLoader:(hz,done)=>done(strokeData[hz])
    });
    const writer=guide;
    const status=document.getElementById('pw-guide-status');
    const practice=()=>writer.quiz({
      onCorrectStroke:({strokesRemaining})=>{ if(strokesRemaining) status.textContent='Осталось черт: '+strokesRemaining; },
      onMistake:()=>{ status.textContent='Сверь направление и порядок. Попробуй эту черту ещё раз.'; },
      onComplete:()=>{ status.textContent='Готово. Теперь попробуй написать иероглиф на пустом поле.'; }
    });
    practice();
    on('pw-play',()=>{
      writer.cancelQuiz();
      status.textContent='Смотри, как появляются черты.';
      document.getElementById('pw-play').disabled=true;
      writer.animateCharacter({onComplete:()=>{
        if(!mount.isConnected) return;
        document.getElementById('pw-play').disabled=false;
        status.textContent='Теперь обведи черты по порядку.';
        practice();
      }});
    });
  }

  function showPaper() {
    target=blitz ? blitz.cards[blitz.index] : target;
    render('<section class="card pw-practice">' +
      button(blitz ? 'К списку' : 'К тренировке','pw-paper-back','small') +
      '<h1>' + (blitz ? 'Блиц · ' + (blitz.index+1) + ' из ' + blitz.cards.length : 'Письмо по памяти') + '</h1>' +
      cue() + '<svg id="pw-paper" class="pw-paper pw-free" viewBox="0 0 320 320" aria-label="Пустое поле для письма"></svg>' +
      '<div class="actions">' + button('Удалить черту','pw-undo','',true) +
      button('Очистить','pw-clear','',true) +
      button('Проверить','pw-check','primary wide',true) + '</div>' +
      (blitz ? button('Пропустить','pw-skip','small') : '') +
      '<div id="pw-feedback" aria-live="polite"></div></section>');
    on('pw-paper-back',blitz ? show : showGuide);
    const paper=document.getElementById('pw-paper');
    const strokes=[];
    let active=null;
    let pointer;
    let submitted=false;
    const undo=document.getElementById('pw-undo');
    const clear=document.getElementById('pw-clear');
    const check=document.getElementById('pw-check');
    const updateButtons=()=>{ undo.disabled=clear.disabled=check.disabled=submitted||!strokes.length; };
    const point=e=>{
      const box=paper.getBoundingClientRect();
      return [Math.max(0,Math.min(paperSize,(e.clientX-box.left)*paperSize/box.width)),
        Math.max(0,Math.min(paperSize,(e.clientY-box.top)*paperSize/box.height))];
    };
    const extend=e=>{
      const samples=e.getCoalescedEvents?.() || [];
      for(const sample of samples.length ? samples : [e]){
        const next=point(sample);
        if(distance(active.points.at(-1),next)>=.8) active.points.push(next);
      }
      active.path.setAttribute('points',active.points.map(pair=>pair.join(',')).join(' '));
    };
    paper.addEventListener('pointerdown',e=>{
      if(submitted||active||(e.pointerType==='mouse'&&e.button!==0)) return;
      paper.setPointerCapture(e.pointerId);
      pointer=e.pointerId;
      const path=document.createElementNS('http://www.w3.org/2000/svg','polyline');
      active={path,points:[point(e)]};
      paper.append(path);
    });
    paper.addEventListener('pointermove',e=>{ if(active&&e.pointerId===pointer) extend(e); });
    const end=e=>{
      if(!active||e.pointerId!==pointer) return;
      if(e.type==='pointerup'){
        extend(e);
        if(active.points.length>1) strokes.push(active);
        else active.path.remove();
      } else active.path.remove();
      active=null;
      updateButtons();
    };
    for(const event of ['pointerup','pointercancel','lostpointercapture']) paper.addEventListener(event,end);
    undo.onclick=()=>{ strokes.pop().path.remove(); updateButtons(); };
    clear.onclick=()=>{ strokes.length=0; paper.replaceChildren(); active=null; updateButtons(); };
    const submit=skip=>{
      submitted=true;
      const verdict=skip ? {ok:false,note:'Иероглиф пропущен.'} : checkStrokes(strokes.map(stroke=>stroke.points),strokeData[target.hz]);
      updateButtons();
      if(blitz){
        document.getElementById('pw-skip').disabled=true;
        blitz.results.push({entry:target,ok:verdict.ok});
      }
      renderFeedback(verdict);
    };
    check.onclick=()=>submit(false);
    if(blitz) on('pw-skip',()=>submit(true));
  }

  function normalizeStrokes(strokes) {
    const points=strokes.flat();
    const xs=points.map(point=>point[0]), ys=points.map(point=>point[1]);
    const left=Math.min(...xs), top=Math.min(...ys);
    const scale=Math.max(Math.max(...xs)-left,Math.max(...ys)-top,1);
    return strokes.map(stroke=>stroke.map(([x,y])=>[(x-left)/scale,(y-top)/scale]));
  }

  function evenlySpaced(stroke) {
    const lengths=[0];
    for(let i=1;i<stroke.length;i++) lengths.push(lengths[i-1]+distance(stroke[i-1],stroke[i]));
    let segment=1;
    return Array.from({length:16},(_,i)=>{
      const offset=lengths.at(-1)*i/15;
      while(segment<lengths.length-1&&lengths[segment]<offset) segment++;
      const fraction=(offset-lengths[segment-1])/(lengths[segment]-lengths[segment-1]||1);
      return stroke[segment-1].map((value,axis)=>value+(stroke[segment][axis]-value)*fraction);
    });
  }

  function checkStrokes(attempt,data) {
    const expected=data.medians;
    if(attempt.length!==expected.length) return {
      ok:false,note:'На листе ' + attempt.length + ' ' + plural(attempt.length,'черта','черты','черт') +
        '. В образце ' + expected.length + ' ' + plural(expected.length,'черта','черты','черт') + '.'
    };
    const drawn=normalizeStrokes(attempt).map(evenlySpaced);
    const model=normalizeStrokes(expected.map(stroke=>stroke.map(([x,y])=>[x,-y]))).map(evenlySpaced);
    const compare=(a,b)=>a.reduce((sum,point,i)=>sum+distance(point,b[i]),0)/a.length;
    const wrong=drawn.findIndex((stroke,i)=>{
      const direct=compare(stroke,model[i]);
      const reverse=compare([...stroke].reverse(),model[i]);
      const backwards=distance(model[i][0],model[i].at(-1))>.12 && reverse+.05<direct;
      return direct>.16||backwards;
    });
    return wrong<0 ? {ok:true,note:'Число, порядок и направление черт совпали с образцом.'} :
      {ok:false,note:'Сверь форму, порядок и направление черты № '+(wrong+1)+'.'};
  }

  function modelSvg(hz) {
    const {transform}=HanziWriter.getScalingTransform(58,58,4);
    return '<svg width="58" height="58" viewBox="0 0 58 58" role="img" aria-label="' + esc(hz) + '">' +
      '<g fill="currentColor" transform="' + esc(transform) + '">' +
      strokeData[hz].strokes.map(path=>'<path d="' + esc(path) + '"></path>').join('') +
      '</g></svg>';
  }

  function saveQueue() {
    try { localStorage.setItem(queueKey,JSON.stringify(saved)); }
    catch(error) { toast('Отметки сохранятся до закрытия страницы.'); }
  }

  function renderFeedback({ok,note}) {
    const savedHere=saved.some(item=>item.hz===target.hz);
    const container=document.getElementById('pw-feedback');
    container.innerHTML='<div class="pw-verdict '+(ok?'pw-ok':'pw-wrong')+'"><div><strong>' +
      (ok?'Получилось':'Сверь с образцом') + '</strong><p>' + esc(note) +
      '</p></div><div class="pw-model"><small>Образец</small>' + modelSvg(target.hz) + '</div></div>' +
      '<div class="actions">' +
      (blitz ? button(blitz.index+1<blitz.cards.length?'Дальше':'Итоги блица','pw-next','primary wide') :
        button('Ещё попытка','pw-retry') + button(savedHere?'✓ В блице':'Отметить для блица','pw-save','primary')) +
      '</div>';
    if(blitz){
      on('pw-next',()=>{
        blitz.index++;
        if(blitz.index<blitz.cards.length) showPaper(); else showSummary();
      });
    } else {
      on('pw-retry',showPaper);
      on('pw-save',()=>{
        const index=saved.findIndex(item=>item.hz===target.hz);
        if(index>=0) saved.splice(index,1);
        else if(saved.length<maxBlitz) saved.push({...target});
        else { toast('В блице уже 10 иероглифов. Один можно убрать в списке.'); return; }
        saveQueue();
        document.getElementById('pw-save').textContent=saved.some(item=>item.hz===target.hz)?'✓ В блице':'Отметить для блица';
      });
    }
    container.scrollIntoView({block:'nearest'});
  }

  function startBlitz(items) {
    const cards=shuffle([...items]);
    if(cards.length>1&&cards.every((card,i)=>card.hz===items[i].hz)) cards.push(cards.shift());
    blitz={cards,index:0,results:[]};
    showPaper();
  }

  function showSummary() {
    const errors=blitz.results.filter(item=>!item.ok).map(item=>item.entry);
    render('<section class="card pw-practice"><h1>Блиц завершён</h1>' +
      '<p class="pw-score">Верно ' + (blitz.cards.length-errors.length) + ' из ' + blitz.cards.length + '</p>' +
      (errors.length ? '<div class="pw-review"><strong>Стоит повторить</strong><div class="pw-tags">' +
        errors.map(entry=>sign(entry.hz)).join('') + '</div></div>' : '') +
      '<div class="actions">' + button('К списку','pw-list') +
      (errors.length ? button('Повторить ошибки','pw-review','primary') :
        button('Ещё блиц','pw-again','primary')) + '</div></section>');
    on('pw-list',show);
    if(errors.length) on('pw-review',()=>startBlitz(errors));
    else on('pw-again',()=>startBlitz(saved));
  }

  return {show,dispose};
};
