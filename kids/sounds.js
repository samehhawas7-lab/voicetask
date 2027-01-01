// ============================================================
// أصوات بندق: موسيقى وتصقيف للصح، ونغمة خفيفة للي لسه، وزقزقة قبل كلامه
// معمولة كلها هنا (WebAudio) من غير ملفات. كل دالة بترجّع مدتها بالملّي ثانية، أو 0 لو مقفولة
// ============================================================
window.KidsSound=(function(){
  "use strict";
  var AC=window.AudioContext||window.webkitAudioContext, ac=null, out=null, turn=0;
  function on(){ return !!AC&&localStorage.getItem("kids_sfx")!=="0"; }
  function unlock(){ // لازم من جوه دوسة
    if(!on()) return; try{ if(!ac) ac=new AC(); if(ac.state!=="running") ac.resume().catch(function(){}); }catch(e){}
  }
  function bus(x){ var g=x.createGain(), k=x.createDynamicsCompressor(); g.gain.value=.5; g.connect(k); k.connect(x.destination); return g; }
  function note(x,o,f,at,len,type,vol,to){
    var s=x.createOscillator(), g=x.createGain(); s.type=type||"triangle"; s.frequency.setValueAtTime(f,at); if(to) s.frequency.exponentialRampToValueAtTime(to,at+len);
    g.gain.setValueAtTime(.0001,at); g.gain.exponentialRampToValueAtTime(vol||.5,at+.02); g.gain.exponentialRampToValueAtTime(.0001,at+len);
    s.connect(g); g.connect(o); s.start(at); s.stop(at+len+.02);
  }
  function claps(x,o,at,len){ // تصقيف: خبطات كتير قصيرة فوق بعض
    var n=Math.floor(x.sampleRate*len), b=x.createBuffer(1,n,x.sampleRate), d=b.getChannelData(0), k, i;
    for(k=0;k<len*55;k++){ var p=Math.floor(Math.random()*n*.94), v=.25+Math.random()*.5, m=Math.floor(x.sampleRate*.018); for(i=0;i<m&&p+i<n;i++) d[p+i]+=(Math.random()*2-1)*v*Math.exp(-i/(m*.28)); }
    var s=x.createBufferSource(), f=x.createBiquadFilter(), g=x.createGain(); s.buffer=b; f.type="bandpass"; f.frequency.value=1500; f.Q.value=.7;
    g.gain.setValueAtTime(.0001,at); g.gain.linearRampToValueAtTime(.9,at+.15); g.gain.setValueAtTime(.9,at+len*.6); g.gain.linearRampToValueAtTime(.0001,at+len);
    s.connect(f); f.connect(g); g.connect(o); s.start(at);
  }
  var TUNES=[[523,659,784,1047],[587,740,880,740,1175],[523,523,784,659,1047]];
  var PLAY={
    right:function(x,o,at,i){ var t=TUNES[i%TUNES.length], s=.13; t.forEach(function(f,k){ var last=k===t.length-1; note(x,o,f,at+k*s,last?.6:.2); note(x,o,f/2,at+k*s,last?.6:.2,"sine",.25); }); claps(x,o,at+.25,1.35); return 1600; },
    wrong:function(x,o,at){ note(x,o,392,at,.22,"sine",.45,370); note(x,o,311,at+.24,.38,"sine",.45,277); return 650; }, // هادية، مش زعيق
    hi:function(x,o,at){ note(x,o,880,at,.07,"square",.12,1175); note(x,o,1175,at+.09,.07,"square",.12,988); note(x,o,1319,at+.18,.1,"square",.12,1760); return 300; }
  };
  function play(name){
    if(!on()||!PLAY[name]) return 0; unlock(); if(!ac||ac.state!=="running") return 0;
    stop(); out=bus(ac); return PLAY[name](ac,out,ac.currentTime+.02,turn++);
  }
  function stop(){ if(out){ try{ out.disconnect(); }catch(e){} out=null; } }
  return {play:play, stop:stop, unlock:unlock, on:on, render:function(name,i){ var x=new OfflineAudioContext(1,44100*2,44100); PLAY[name](x,bus(x),.02,i||0); return x.startRendering(); }};
})();
