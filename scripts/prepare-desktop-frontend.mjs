import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = resolve(root, 'TOM-bola_app_estrazioni_def.html');
const outputDirectory = resolve(root, 'dist');
const outputPath = resolve(outputDirectory, 'index.html');

function replaceOnce(source, original, replacement, description) {
  const first = source.indexOf(original);
  if (first === -1) throw new Error(`Expected exactly one source match for ${description}.`);
  if (source.indexOf(original, first + original.length) !== -1) {
    throw new Error(`Expected exactly one source match for ${description}.`);
  }
  return source.slice(0, first) + replacement + source.slice(first + original.length);
}

// Git checks out text files with CRLF on Windows; normalize before exact source patches.
let html = (await readFile(sourcePath, 'utf8')).replace(/\r\n?/g, '\n');
const brandStart = html.indexOf('<div class="brand-lockup">');
const headerEnd = html.indexOf('</header>', brandStart);
if (brandStart === -1 || headerEnd === -1 || html.indexOf('<div class="brand-lockup">', brandStart + 1) !== -1) {
  throw new Error('Could not locate the single existing TOM-BOLA logo.');
}
const brandMarkup = html.slice(brandStart, headerEnd).trim();
const existingSeaMap = html.match(/\.drawbox:before\{[^}]*background-image:url\('([^']+)'\)/)?.[1];
const existingSailboat = html.match(/\.drawbox:after\{[^}]*background-image:url\('([^']+)'\)/)?.[1];
if (!existingSeaMap || !existingSailboat) {
  throw new Error('Could not locate the existing TOM-BOLA nautical illustrations.');
}

const welcomeStyles = `
#welcomeScreen{position:fixed;inset:0;z-index:10000;display:grid;place-items:center;overflow-y:auto;box-sizing:border-box;padding:clamp(14px,4vw,48px);background:linear-gradient(145deg,#062f52 0%,#0b568e 58%,#073759 100%);color:#18334d}
#gameApp{display:flex;flex-direction:column;flex:1 1 0;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden}
#gameApp .board-main{flex:1 1 0;height:auto!important;min-height:0!important;overflow:hidden}
#gameApp .board-panel{flex:1 1 auto;width:100%;min-width:0;min-height:0}
#gameApp .grid{flex:1 1 auto;width:100%;height:100%;min-width:0;min-height:0;display:grid;grid-template-columns:repeat(9,minmax(0,1fr));grid-template-rows:minmax(0,1fr);grid-auto-flow:column;align-items:stretch}
#gameApp .number-col{display:grid;width:100%;height:100%;min-width:0;min-height:0;grid-template-columns:minmax(0,1fr);grid-template-rows:18px repeat(11,minmax(0,1fr));align-content:stretch;gap:clamp(2px,.3vh,4px)}
#gameApp .cell{display:grid;width:100%;height:auto;min-width:0;min-height:0;box-sizing:border-box;aspect-ratio:auto;align-self:stretch;place-items:center}
#drawPopup[aria-busy="true"] .popup-card{cursor:progress}
.popup-close:disabled{opacity:.35;cursor:default}
#welcomeScreen[hidden]{display:none}
.welcome-card{position:relative;isolation:isolate;overflow:hidden;width:min(900px,100%);box-sizing:border-box;padding:clamp(24px,5vw,58px);border:1px solid #ffffffa8;border-radius:24px;background:#fff;box-shadow:0 24px 70px #001c3670;text-align:center}
.welcome-art{position:absolute;inset:0;z-index:0;overflow:hidden;pointer-events:none}
.welcome-map{position:absolute;top:20px;left:24px;width:clamp(88px,11vw,128px);height:104px;background:url("${existingSeaMap}") center/contain no-repeat;opacity:.34}
.welcome-boat{position:absolute;right:24px;bottom:30px;width:clamp(118px,14vw,164px);height:124px;background:url("${existingSailboat}") center/contain no-repeat;opacity:.62}
.welcome-route{position:absolute;inset:0;width:100%;height:100%;opacity:.22}
.welcome-content{position:relative;z-index:1;text-align:center}
.welcome-brand{display:flex;justify-content:center;margin:0 auto 16px}
#welcomeScreen .brand-lockup{justify-content:center;gap:12px}
#welcomeScreen .brand-lockup img{width:clamp(72px,10vw,112px);height:clamp(72px,10vw,108px)}
#welcomeScreen .brand{font-size:clamp(40px,7vw,64px)}
#welcomeScreen .sub{font-size:clamp(9px,1.3vw,12px);white-space:normal}
.welcome-title{margin:12px 0 20px;color:#073f70;font-size:clamp(25px,4vw,38px);line-height:1.15;font-weight:900}
.welcome-copy{max-width:730px;margin:0 auto;color:#29445c;font-size:clamp(16px,2vw,20px);line-height:1.6}
.welcome-copy p{margin:0 0 16px}
.welcome-copy .welcome-emphasis{margin-top:22px;color:#e9163a;font-size:clamp(19px,2.4vw,25px);font-weight:900}
.welcome-actions{display:grid;place-items:center;width:100%;box-sizing:border-box;padding-top:8px}
.welcome-cta-frame{display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:fit-content;max-width:100%;padding:12px;border:4px solid #20b9ed;border-radius:22px}
.welcome-cta{display:block;position:relative;z-index:2;width:fit-content;max-width:100%;margin:0;min-height:58px;padding:15px 28px;border:0;border-radius:12px;background:#ed1539;color:#fff;font-size:clamp(16px,2vw,20px);font-weight:900;letter-spacing:.04em;cursor:pointer;box-shadow:0 5px 0 #b50d2a;transition:transform .15s ease,box-shadow .15s ease}
.welcome-cta:hover{transform:translateY(-2px);box-shadow:0 7px 0 #b50d2a}
.welcome-cta:focus-visible{outline:2px solid #fff;outline-offset:-6px}
.welcome-wave{position:absolute;z-index:0;left:-8%;right:-8%;bottom:-76px;height:150px;border-radius:48% 52% 0 0/42% 42% 0 0;background:linear-gradient(100deg,#25b6ed,#0b568e 60%,#073f70);opacity:.12;pointer-events:none}
.welcome-wave:before{content:"";position:absolute;left:0;right:0;top:-18px;height:58px;border-top:3px solid #21b5ea;border-radius:50%}
@media(max-width:600px){.welcome-card{padding:24px 18px 34px;border-radius:18px}.welcome-map{top:8px;left:8px;width:68px;height:70px;opacity:.22}.welcome-boat{right:8px;bottom:10px;width:88px;height:78px;opacity:.38}.welcome-route{opacity:.1}.welcome-brand{margin-bottom:10px}.welcome-title{margin:8px 0 16px}.welcome-copy p{margin-bottom:12px}.welcome-copy .welcome-emphasis{margin-top:16px}.welcome-actions{padding-top:6px}.welcome-cta-frame{width:100%;padding:10px;border-width:3px;border-radius:19px}.welcome-cta{width:100%}}
`;
html = replaceOnce(html, '</style>', `${welcomeStyles}</style>`, 'welcome screen styles');
const welcomeMarkup = `
<section id="welcomeScreen" role="dialog" aria-modal="true" aria-labelledby="welcomeTitle">
  <div class="welcome-card">
    <div class="welcome-content">
      <div id="welcomeBrand" class="welcome-brand">${brandMarkup}</div>
      <h1 id="welcomeTitle" class="welcome-title">TOM – Tutti gli Occhi sul Mediterraneo</h1>
      <div class="welcome-copy">
        <p>Una tombola solidale per sostenere TOM, un progetto di monitoraggio civile nel Mediterraneo centrale.</p>
        <p>Siamo presenti in mare per osservare e documentare ciò che accade lungo le rotte della migrazione.<br>Quando rileviamo una situazione di pericolo, la segnaliamo a chi può intervenire.</p>
        <p class="welcome-emphasis">Il Mediterraneo non deve essere un mare invisibile.</p>
      </div>
      <div class="welcome-actions">
        <div class="welcome-cta-frame">
          <button id="enterGame" class="welcome-cta" type="button" autofocus>ENTRA NEL GIOCO</button>
        </div>
      </div>
    </div>
    <div class="welcome-art" aria-hidden="true">
      <div class="welcome-map"></div>
      <div class="welcome-boat"></div>
      <svg class="welcome-route" viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true">
        <path d="M45 110 C18 210 22 390 58 492" fill="none" stroke="#20b9ed" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 13"/>
        <path d="M955 120 C982 235 975 390 940 492" fill="none" stroke="#20b9ed" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 13"/>
        <circle cx="45" cy="110" r="7" fill="#ed1539"/><circle cx="940" cy="492" r="7" fill="#20b9ed"/>
      </svg>
    </div>
    <div class="welcome-wave" aria-hidden="true"></div>
  </div>
</section>
<div id="gameApp" inert aria-hidden="true">`;
html = replaceOnce(html, '<body>', `<body>${welcomeMarkup}`, 'welcome screen and inert game');
html = replaceOnce(html, '<script>', '</div>\n<script>', 'close game interface wrapper');

html = replaceOnce(
  html,
  '<div class="voice-tools"><select id="voiceChoice" aria-label="Voce italiana"><option value="">Scelta automatica della voce italiana</option></select><button class="btn" id="testVoice" type="button">Prova la voce</button></div>',
  '<div class="voice-tools"><select id="voiceChoice" aria-label="Voce italiana"><option value="">Scelta automatica della voce italiana locale</option></select><button class="btn" id="testVoice" type="button">Prova la voce</button></div><div id="voiceStatus" role="status" aria-live="polite" style="font-size:12px;opacity:.75;margin-top:5px">Controllo delle voci italiane locali…</div>',
  'voice status element',
);
html = replaceOnce(
  html,
  'let drawn=[],busy=false,timer=null,ctx=null,waveNodes=null;',
  'let drawn=[],busy=false,timer=null,ctx=null,waveNodes=null,masterGain=null;',
  'audio state',
);

html = replaceOnce(
  html,
  " function audio(){try{ctx=ctx||new(window.AudioContext||window.webkitAudioContext)();if(ctx.state==='suspended')ctx.resume();return ctx}catch(e){return null}}",
  ` function audio(){
   try{
     if(!ctx){
       const AudioContextClass=window.AudioContext||window.webkitAudioContext;
       if(!AudioContextClass)return null;
       const nextContext=new AudioContextClass(),output=nextContext.createGain();
       output.gain.value=$('sound').checked?1:0;output.connect(nextContext.destination);
       ctx=nextContext;masterGain=output;
     }
     if(ctx.state==='suspended')ctx.resume().catch(()=>{});
     return ctx;
   }catch(e){return null}
 }
 function updateSound(){
   const a=audio();
   if(a&&masterGain)masterGain.gain.setTargetAtTime($('sound').checked?1:0,a.currentTime,.01);
   syncWaves();
 }`,
  'master audio output',
);
html = replaceOnce(html, 'o.connect(g);g.connect(a.destination);o.start(t);o.stop(t+duration+.03);', 'o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+duration+.03);', 'tone output routing');
html = replaceOnce(html, 'const a=audio();if(!a||waveNodes)return;', "const a=audio();if(!a||!$('sound').checked||waveNodes)return;", 'wave mute guard');
html = replaceOnce(html, 'low.connect(gain);gain.connect(a.destination);', 'low.connect(gain);gain.connect(masterGain);', 'wave output routing');
html = replaceOnce(html, 'const lfo=a.createOscillator(),depth=a.createGain();lfo.frequency.value=.085;depth.gain.value=.035;', 'const lfo=a.createOscillator(),depth=a.createGain();lfo.frequency.value=.085;depth.gain.value=.018;', 'sea sound modulation');
html = replaceOnce(html, 'src.start();lfo.start();gain.gain.setTargetAtTime(.045,a.currentTime,.8);', 'src.start();lfo.start();gain.gain.setTargetAtTime(.075,a.currentTime,.18);', 'sea sound fade-in and level');

const voiceStart = html.indexOf(' let italianVoices=[];');
const drawStart = html.indexOf(' function draw(){', voiceStart);
if (voiceStart === -1 || drawStart === -1 || html.indexOf(' let italianVoices=[];', voiceStart + 1) !== -1) {
  throw new Error('Could not locate the single voice block in the source HTML.');
}
const voiceBlock = ` let italianVoices=[];
 function setVoiceAvailability(message,available){
   $('voiceStatus').textContent=message;
   $('voice').disabled=!available;$('voiceChoice').disabled=!available;$('testVoice').disabled=!available;
 }
 function preferredVoice(){
   const selected=$('voiceChoice')?.value;
   if(selected){const found=italianVoices.find(v=>v.name===selected);if(found)return found;}
   const rank=v=>{const n=(v.name+' '+v.voiceURI).toLowerCase();return (/premium|natural|neural|enhanced/.test(n)?4:0)+(/alice|luca|federica|elsa|paola|giorgio|diego/.test(n)?2:0)+(/it-it/.test(v.lang.toLowerCase())?2:0)};
   return [...italianVoices].sort((a,b)=>rank(b)-rank(a))[0]||null;
 }
 function loadVoices(finalCheck=false){
   const select=$('voiceChoice');
   if(!window.speechSynthesis){
     italianVoices=[];select.innerHTML='<option value="">Sintesi vocale non supportata</option>';
     setVoiceAvailability('La sintesi vocale non è disponibile in questa WebView.',false);return;
   }
   const previous=select.value;
   let availableVoices=[];
   try{availableVoices=speechSynthesis.getVoices()}catch(e){}
   italianVoices=availableVoices.filter(v=>/^it([_-]|$)/i.test(v.lang)&&v.localService===true);
   select.innerHTML='';
   if(italianVoices.length){
     const automatic=document.createElement('option');automatic.value='';automatic.textContent='Scelta automatica della voce italiana locale';select.appendChild(automatic);
     italianVoices.forEach(v=>{const o=document.createElement('option');o.value=v.name;o.textContent=v.name+' · '+v.lang;select.appendChild(o)});
     if(italianVoices.some(v=>v.name===previous))select.value=previous;
     else select.value='';
     setVoiceAvailability('Voce italiana locale disponibile. Verrà letto solo il numero estratto.',true);
   }else{
     const option=document.createElement('option');option.value='';option.textContent=availableVoices.length?'Nessuna voce italiana locale':'Ricerca delle voci italiane locali…';select.appendChild(option);
     if(availableVoices.length||finalCheck){
       setVoiceAvailability('Nessuna voce italiana locale disponibile. Installa una voce italiana nelle impostazioni di macOS o Windows.',false);
     }else{
       setVoiceAvailability('Caricamento delle voci italiane locali…',false);
     }
   }
 }
 function sayPhrase(n,preview=false){
   if(!window.speechSynthesis){setVoiceAvailability('La sintesi vocale non è disponibile in questa WebView.',false);return;}
   const voice=preferredVoice();
   if(!voice){loadVoices(true);return;}
   speechSynthesis.cancel();
   const utterance=new SpeechSynthesisUtterance(preview?'Numero quarantadue!':'Numero '+n+'!');
   utterance.lang=voice.lang||'it-IT';utterance.rate=1.02;utterance.pitch=1.08;utterance.volume=1;utterance.voice=voice;
   utterance.onerror=()=>{$('voiceStatus').textContent='La voce italiana locale non è riuscita a leggere il numero.';};
   speechSynthesis.speak(utterance);
 }
 function speak(n){if(!$('voice').checked)return;sayPhrase(n);}

 function openDrawPopup(){
   const popup=$('drawPopup');popup.hidden=false;popup.tabIndex=-1;
   popup.setAttribute('aria-busy',busy?'true':'false');
   $('closePopup').disabled=busy;popup.focus();
 }
 function closeDrawPopup(){
   if(busy)return;
   if(!$('drawPopup').hidden){$('drawPopup').hidden=true;$('draw').focus();}
 }
 $('closePopup').addEventListener('click',closeDrawPopup);
 $('drawPopup').addEventListener('click',e=>{if(e.target===$('drawPopup'))closeDrawPopup();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('drawPopup').hidden)closeDrawPopup();});
`;
html = html.slice(0, voiceStart) + voiceBlock + html.slice(drawStart);
html = replaceOnce(html, ` function draw(){
   if(busy||drawn.length===90)return;
   busy=true;render();const rem=nums.filter(n=>!drawn.includes(n)),pick=rem[Math.floor(Math.random()*rem.length)];
   const box=document.querySelector('.drawbox'),number=$('number');box.classList.add('drawing');number.classList.add('rolling');
   if($('sound').checked)startWaves();
   tone(110,.18,.06,'triangle');
   let ticks=0;
   const total=30;
   function roll(){
     number.textContent=rem[Math.floor(Math.random()*rem.length)];
     ticks++;
     if(ticks<total){
       const progress=ticks/total;
       const delay=48+Math.pow(progress,2.4)*145;
       timer=setTimeout(roll,delay);
     }else{
       drawn.push(pick);number.textContent=pick;number.classList.remove('rolling');stopWaves();
       number.classList.remove('pop');void number.offsetWidth;number.classList.add('pop');
       box.classList.remove('drawing');busy=false;render();openDrawPopup();
       tone(523,.22,.12,'sine');tone(659,.25,.13,'sine',.13);tone(784,.42,.14,'sine',.28);
       speak(pick,stories[pick]?.text);$('status').textContent='Estratto il numero '+pick+'.';
     }
   }
   roll();
 }`, ` function draw(){
   if(busy||drawn.length===90)return;
   busy=true;
   const rem=nums.filter(n=>!drawn.includes(n));
   const pick=rem[Math.floor(Math.random()*rem.length)];
   const popup=$('drawPopup'),card=popup.querySelector('.popup-card'),number=$('number');
   render();
   $('label').textContent='ESTRAZIONE IN CORSO';
   $('caption').textContent='I numeri stanno scorrendo…';
   showStory(null);
   number.textContent='—';number.classList.remove('pop');number.classList.add('rolling');
   card.classList.add('drawing');
   popup.setAttribute('aria-busy','true');
   openDrawPopup();
   if($('sound').checked)startWaves();
   tone(110,.18,.06,'triangle');
   let ticks=0;
   const total=40;
   function finish(){
     drawn.push(pick);
     number.textContent=pick;
     number.classList.remove('rolling');
     number.classList.remove('pop');void number.offsetWidth;number.classList.add('pop');
     card.classList.remove('drawing');
     stopWaves();
     busy=false;timer=null;
     popup.setAttribute('aria-busy','false');$('closePopup').disabled=false;
     $('label').textContent='NUMERO ESTRATTO';
     render();
     tone(523,.22,.12,'sine');tone(659,.25,.13,'sine',.13);tone(784,.42,.14,'sine',.28);
     speak(pick);$('status').textContent='Estratto il numero '+pick+'.';
   }
   function roll(){
     number.textContent=rem[Math.floor(Math.random()*rem.length)];
     ticks++;
     if(ticks<total){
       const progress=ticks/(total-1);
       const delay=25+220*progress*progress;
       timer=setTimeout(roll,delay);
     }else finish();
   }
   roll();
 }`, 'four-second animated draw sequence');
html = replaceOnce(html, 'if(busy||!drawn.length)return;closeDrawPopup();', 'if(busy||!drawn.length)return;closeDrawPopup();if(window.speechSynthesis)speechSynthesis.cancel();', 'stop speech when undoing');
html = replaceOnce(
  html,
  'const $=id=>document.getElementById(id), nums=Array.from({length:90},(_,i)=>i+1);',
  `const $=id=>document.getElementById(id), nums=Array.from({length:90},(_,i)=>i+1);
 $('enterGame').addEventListener('click',()=>{
   $('welcomeScreen').hidden=true;
   $('gameApp').inert=false;$('gameApp').removeAttribute('aria-hidden');
   $('draw').focus();
 });`,
  'welcome button behavior',
);
html = replaceOnce(
  html,
  ` function reset(){
   if(busy)return;closeDrawPopup();if(drawn.length&&!confirm('Vuoi iniziare una nuova partita?'))return;
   drawn=[];$('number').textContent='—';$('status').textContent='Nuova partita pronta.';render();
 }`,
  ` function reset(){
   if(busy)return;if(drawn.length&&!confirm('Vuoi iniziare una nuova partita?'))return;
   closeDrawPopup();if(window.speechSynthesis)speechSynthesis.cancel();
   drawn=[];$('number').textContent='—';$('status').textContent='Nuova partita pronta.';render();
 }`,
  'desktop reset confirmation',
);
html = replaceOnce(
  html,
  "source.href=item.url;source.target='_blank';source.rel='noopener noreferrer';",
  `source.href=item.url;source.target='_blank';source.rel='noopener noreferrer';
   const opener=window.__TAURI__?.opener;
   if(opener?.openUrl)source.addEventListener('click',e=>{e.preventDefault();opener.openUrl(item.url).catch(()=>{$('status').textContent='Impossibile aprire la fonte. Verifica la connessione.';});});`,
  'external source link handling',
);
html = replaceOnce(
  html,
  ` $('draw').onclick=draw;$('undo').onclick=undo;$('reset').onclick=reset;
 if(window.speechSynthesis){loadVoices();speechSynthesis.onvoiceschanged=loadVoices;}
 $('voiceChoice').addEventListener('change',()=>{if($('voiceChoice').value){} });
 $('testVoice').onclick=()=>sayPhrase(42,'');
 $('sound').addEventListener('change',syncWaves);`,
  ` $('draw').onclick=draw;$('undo').onclick=undo;$('reset').onclick=reset;
 $('testVoice').onclick=()=>sayPhrase(42,true);
 $('sound').addEventListener('change',updateSound);
 if(window.speechSynthesis){
   loadVoices();speechSynthesis.onvoiceschanged=()=>loadVoices();
   setTimeout(()=>loadVoices(true),1500);
 }else loadVoices(true);`,
  'desktop event wiring',
);

const desktopLayoutStyles = "\n/* TOM-BOLA desktop: tabellone sempre visibile e comandi essenziali */\nhtml,body{min-height:100%;height:100%;overflow:hidden}\n#gameApp{display:flex;flex:1 1 auto;min-height:0;flex-direction:column}\nbody{display:flex;flex-direction:column}\nheader{flex:0 0 auto;min-height:76px;padding:6px 18px}\nheader img{max-height:64px}\nmain{width:100%;height:auto;min-height:0;flex:1 1 auto;max-width:1900px;margin:0 auto;padding:10px 18px 8px;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;align-items:stretch}\n.panel.board-panel{display:flex;flex:1 1 auto;flex-direction:column;min-height:0;padding:10px 12px}\n.board-panel .head{margin-bottom:7px;flex:0 0 auto}\n.board-panel .grid{flex:1 1 auto;min-height:0;height:100%;grid-template-columns:repeat(9,minmax(0,1fr));gap:5px}\n.number-col{grid-template-rows:auto repeat(10,minmax(0,1fr));gap:3px}\n.cell{aspect-ratio:auto;min-height:0;border-radius:6px;font-size:clamp(15px,1.8vw,25px);line-height:1}\n.range{font-size:10px;padding:1px 0}\n.side{display:contents}\n.game-primary{display:flex;justify-content:center;flex:0 0 auto}\n#draw{width:min(460px,100%);min-height:54px;padding:12px 20px;border-radius:12px;font-size:clamp(18px,2vw,23px);box-shadow:0 3px 0 #a70f2b}\n.game-history{flex:0 0 auto;padding:7px 12px;min-height:50px}\n.game-history .head{margin-bottom:5px;font-size:12px;letter-spacing:.5px}\n.game-history .history{justify-content:center;gap:5px;max-height:32px;overflow:hidden}\n.game-history .pill{min-width:28px;height:28px;padding:0 7px;display:grid;place-items:center;font-size:13px}\n.game-utility{display:flex;justify-content:center;align-items:center;gap:8px;flex:0 0 auto}\n.game-utility .btn{padding:7px 12px;font-size:12px;border-radius:8px}\n#optionsToggle{font-weight:800}\n#desktopOptions{display:none;flex:0 0 auto;padding:10px 12px;font-size:12px;gap:10px}\n#desktopOptions.open{display:flex}\n#desktopStatus{flex:0 0 auto;text-align:center;font-size:11px;min-height:13px}\nfooter{flex:0 0 auto;padding:6px 10px;font-size:10px}\n.draw-modal[hidden]{display:none}\n.draw-modal{position:fixed;inset:0;z-index:12000;display:grid;place-items:center;padding:20px;box-sizing:border-box;background:#061b2dd9;opacity:0;transition:opacity .2s ease}\n.draw-modal.open{opacity:1}\n.draw-modal-card{position:relative;width:min(760px,94vw);max-height:90vh;overflow:auto;box-sizing:border-box;padding:28px 32px 26px;border:1px solid #ffffff50;border-radius:22px;background:linear-gradient(145deg,#073f70,#0b568e);color:#fff;text-align:center;box-shadow:0 24px 80px #00101f99;transform:translateY(16px) scale(.94);transition:transform .28s cubic-bezier(.2,.8,.2,1)}\n.draw-modal.open .draw-modal-card{transform:translateY(0) scale(1)}\n.draw-modal-close{position:absolute;top:10px;right:12px;width:36px;height:36px;border:0;border-radius:50%;background:#ffffff20;color:#fff;font-size:25px;line-height:1;cursor:pointer}\n.draw-modal-label{font-size:12px;font-weight:900;letter-spacing:2px;color:#d9e8f4}\n.draw-modal .number{font-size:clamp(140px,25vw,260px);margin:4px 0 0;letter-spacing:-8px}\n.draw-modal .caption{font-size:15px;margin-top:0}\n.draw-modal .story{display:block;max-width:650px;margin:18px auto 0;padding:16px 10px 0;border-top:1px solid #ffffff55}\n.draw-modal .story:not(.visible){display:none}\n.draw-modal .story .story-text{font-size:clamp(17px,2vw,22px);line-height:1.35}\n.draw-modal .story .story-source{font-size:11px;color:#bfe9fa}\n.draw-modal-continue{display:inline-block;margin-top:22px;min-width:190px;padding:12px 24px;border:0;border-radius:10px;background:#ed1539;color:#fff;font-size:15px;font-weight:900;cursor:pointer}\n@media(max-height:700px){\n  header{min-height:62px;padding:4px 14px}\n  header img{max-height:52px}\n  main{height:auto;min-height:0;flex:1 1 auto;padding:7px 12px 5px;gap:6px}\n  .panel.board-panel{padding:7px 9px}\n  .board-panel .grid{gap:3px}\n  .number-col{gap:2px}\n  .cell{font-size:clamp(13px,1.55vw,21px)}\n  .game-history{padding:5px 9px;min-height:42px}\n  .game-history .pill{height:24px;min-width:24px;font-size:12px}\n  #draw{min-height:46px;padding:9px 16px}\n}\n@media(max-width:700px){\n  html,body{overflow:auto;height:auto;min-height:100%}\n  main{height:auto;min-height:calc(100vh - 120px);padding:8px;gap:8px}\n  .panel.board-panel{min-height:390px}\n  .board-panel .grid{min-height:350px;gap:3px}\n  .cell{font-size:clamp(12px,2.4vw,18px)}\n  .game-utility{flex-wrap:wrap}\n  #desktopOptions.open{flex-wrap:wrap}\n  .draw-modal-card{padding:26px 18px 20px}\n}";
html = replaceOnce(html, '</style>', desktopLayoutStyles + '</style>', 'desktop game layout styles');
const desktopLayoutScript = "\n // Reorganize the desktop screen: board, extraction, recent numbers and compact options.\n const appMain=document.querySelector('main');\n const boardPanel=appMain.querySelector('.board-panel');\n const drawBox=$('label').closest('.drawbox');\n const drawButton=$('draw'),undoButton=$('undo'),resetButton=$('reset');\n const historyPanel=appMain.querySelector('.historypanel');\n const optionsPanel=appMain.querySelector('.opts');\n const statusLine=$('status');\n const modal=document.createElement('div');\n modal.id='drawModal';modal.className='draw-modal';modal.hidden=true;\n modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-label','Numero estratto');\n const modalCard=document.createElement('div');modalCard.className='draw-modal-card drawbox';\n const closeModal=document.createElement('button');closeModal.className='draw-modal-close';closeModal.type='button';closeModal.setAttribute('aria-label','Chiudi');closeModal.textContent='×';\n const modalLabel=document.createElement('div');modalLabel.className='draw-modal-label';modalLabel.textContent='NUMERO ESTRATTO';\n const modalContinue=document.createElement('button');modalContinue.className='draw-modal-continue';modalContinue.type='button';modalContinue.textContent='CONTINUA';\n modalCard.append(closeModal,modalLabel,$('number'),$('caption'),$('story'),modalContinue);\n modal.appendChild(modalCard);document.body.appendChild(modal);\n drawBox.remove();\n\n const primary=document.createElement('div');primary.className='game-primary';primary.appendChild(drawButton);\n historyPanel.classList.add('game-history');\n const utility=document.createElement('div');utility.className='game-utility';\n const optionsToggle=document.createElement('button');optionsToggle.id='optionsToggle';optionsToggle.className='btn';optionsToggle.type='button';optionsToggle.textContent='Opzioni ▾';optionsToggle.setAttribute('aria-expanded','false');\n utility.append(optionsToggle,undoButton,resetButton);\n optionsPanel.id='desktopOptions';optionsPanel.hidden=true;\n statusLine.id='desktopStatus';\n appMain.replaceChildren(boardPanel,primary,historyPanel,utility,optionsPanel,statusLine);\n optionsToggle.addEventListener('click',()=>{\n   const expanded=optionsPanel.classList.toggle('open');\n   optionsPanel.hidden=!expanded;optionsToggle.textContent=expanded?'Opzioni ▴':'Opzioni ▾';optionsToggle.setAttribute('aria-expanded',String(expanded));\n });\n function closeDrawModal(){\n   modal.classList.remove('open');modal.setAttribute('aria-hidden','true');\n   setTimeout(()=>{if(!modal.classList.contains('open'))modal.hidden=true;},220);\n   drawButton.focus();\n }\n function openDrawModal(n){\n   modalLabel.textContent='NUMERO ESTRATTO';\n   modal.hidden=false;modal.setAttribute('aria-hidden','false');\n   modal.classList.remove('open');void modal.offsetWidth;modal.classList.add('open');\n   modalContinue.focus();\n }\n closeModal.addEventListener('click',closeDrawModal);\n modalContinue.addEventListener('click',closeDrawModal);\n modal.addEventListener('click',e=>{if(e.target===modal)closeDrawModal();});\n document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!modal.hidden)closeDrawModal();});\n";
html = replaceOnce(html, ' render();\n})();', ' render();\n' + desktopLayoutScript + '\n})();', 'desktop screen restructuring');
html = replaceOnce(html, "box.classList.remove('drawing');busy=false;render();\n       tone(523", "box.classList.remove('drawing');busy=false;render();openDrawModal(pick);\n       tone(523", 'open extraction result popup');
await rm(outputDirectory, { recursive: true, force: true });
await mkdir(outputDirectory, { recursive: true });
await writeFile(outputPath, html, 'utf8');
console.log(`Prepared ${outputPath}`);
