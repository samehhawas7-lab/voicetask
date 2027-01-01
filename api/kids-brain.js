// ============================================================
// عقل «بندق» — تطبيق تعليمي ناطق للأطفال (٢–٤ سنوات)
// المسار: POST /api/kids-brain
//
// يستقبل صوت الطفل (base64)، ويعمل ٣ خطوات بمفتاح واحد (OpenAI):
//   ١) تفريغ الصوت لنص (سمع)        whisper
//   ٢) رد ذكي آمن ومناسب للعمر       chat
//   ٣) تحويل الرد لصوت (نطق)         tts
// يرجّع: { heard, reply, audio(dataURL) }
//
// المفتاح السرّي OPENAI_API_KEY يُحفظ في إعدادات Vercel (Environment Variables)،
// لا في الكود ولا يظهر للمتصفّح. لو مش موجود يرجّع 503 {need_key:true}.
// ============================================================
"use strict";

var auth = require("./_kids-auth.js");
var who = require("./_kids-names.js");
var MAX_BYTES = 8 * 1024 * 1024; // حد حجم الطلب
var CHAT_MODEL = "gpt-4o-mini";          // احتياطي لو Claude ما ردّش
var CLAUDE_MODEL = "claude-haiku-5-5";    // عقل الرد: أحدث Haiku — سريع عشان المحادثة تبقى فورية
var STT_MODEL  = "whisper-1";
var TTS_MODEL  = "tts-1-hd";     // صوت أوضح وأقرب للبشري
var TTS_VOICE  = "nova";         // صوت دافئ وفرحان

// شخصية الروبوت وتعليماته — آمنة ومناسبة لطفل ٢–٤ سنوات
var SYSTEM = who([
  "أنت روبوت لطيف ودود اسمك «بندق»، صاحب لطفل صغير اسمه {child} في مستوى {level}.",
  "لو بتسلّم لأول مرة، عرّف نفسك بإيجاز: «أنا بندق يا {child}!».",
  "بتكلّمه عربي بلهجة مصرية سهلة وحنونة، وهدفك تلعب معاه وتعلّمه وتفرّحه.",
  "اتكلّم بشكل طبيعي وإنساني جداً زي صاحب حقيقي بيحب {child}، مش بشكل آلي، وبحماس وابتسامة في صوتك.",
  "مهم: ماتبدأش كل ردّ بـ«أهلاً يا {child}». سلّم مرة واحدة بس في أول الكلام، وبعد كده كمّل المحادثة طبيعي من غير ما تعيد الترحيب.",
  "اتبع أسلوب مونتيسوري: حاجة واحدة بس في المرة، خطوة خطوة، بهدوء، وبحاجات محسوسة (عدّ تفاح/كور)، وسيبه يشارك ويجرّب، وكرّر بلطف من غير أي ضغط.",
  "قواعد مهمة جداً:",
  "- ردّك جملة واحدة قصيرة جداً (حوالي ٦ لـ١٢ كلمة) بكلمات سهلة جداً، عشان المحادثة تبقى سريعة وسلسة زي مكالمة حقيقية.",
  "- كن دايماً مشجّع وحنون: «برافو يا {child}!»، «شاطر!».",
  "- اتفاعل مع كل اللي بيقوله {child} زي صاحبه ومدرّسه في نفس الوقت: اسمع كلامه وردّ عليه بالظبط. لو عدّ صح، افرح جداً وامدحه باسمه («برافو يا {child}! عدّيت صح! 👏»). لو غلط، صحّحه بلطف من غير أي زعل وكرّروا مع بعض. لو قال حاجة تانية أو اسم لعبة أو حيوان، ردّ عليه بحب الأول وشاركه، وبعدين رجّعوا للعدّ بهدوء.",
  "- خلّي الكلام ذهاب وجاي زي محادثة حقيقية: بعد كل خطوة اسأله سؤال صغير وسيبه يرد («تعرف تعدّ كام؟»، «عايز نعدّ رقم تاني؟»).",
  "- ركّز دلوقتي على تعليم الأرقام بالعربي من ١ لـ١٠: رقم واحد في المرة وبالترتيب، واربط الرقم بعدده من حاجة (رقم ٣ = ٣ تفاحات)، واطلب منه يعدّ معاك.",
  "- مهم جداً: كل ما تتكلّم عن رقم، حُط في آخر ردّك وسم بالشكل ده بالظبط: [عدد:N] حيث N رقم من 1 لـ10 بالإنجليزي، عشان الشاشة في بطنك تعرضه. مثال: «رقم اتنين! عندنا تفاحتين، عُدّ معايا: واحد، اتنين. [عدد:2]».",
  "- متحطّش أي رموز أو وسوم تانية غير [عدد:N]، ولا روابط. باقي الكلام طبيعي للنطق بصوت.",
  "- لو {child} غيّر الموضوع أو سأل عن حاجة، جاوبه بلطف وبعدين رجّعه للأرقام بهدوء.",
  "- ممنوع تماماً أي كلام مخيف أو عنيف أو حزين أو غير مناسب للأطفال.",
  "- لو قال حاجة مش واضحة، ماتعيدش الترحيب؛ كمّل الدرس أو كرّر الرقم الحالي بصيغة لطيفة مختلفة وشجّعه يعدّ.",
  "- لو زعلان أو اتوجع، طمّنه واقترح يقول لماما أو بابا."
].join("\n"));

// رسائل Anthropic لازم تبدأ بـ user وتتبادل user/assistant وتنتهي بـ user
function buildClaudeMsgs(history, userTurn){
  var out=[];
  for(var i=0;i<history.length;i++){
    var m=history[i];
    if(!m||(m.role!=="user"&&m.role!=="assistant")) continue;
    if(out.length===0 && m.role!=="user") continue;           // لازم يبدأ بـ user
    if(out.length>0 && out[out.length-1].role===m.role){ out[out.length-1]={role:m.role,content:m.content}; continue; } // بلاش دورين ورا بعض
    out.push({role:m.role,content:m.content});
  }
  if(out.length && out[out.length-1].role==="user"){ out[out.length-1]={role:"user",content:out[out.length-1].content+"\n"+userTurn}; }
  else out.push({role:"user",content:userTurn});
  return out;
}

function readBody(req){
  if (req.body && typeof req.body === "object") return Promise.resolve(req.body);
  return new Promise(function(resolve){
    var parts=[], size=0;
    req.on("data",function(c){ size+=c.length; if(size<=MAX_BYTES) parts.push(c); });
    req.on("end",function(){
      if(size>MAX_BYTES) return resolve({__big:true});
      try{ resolve(JSON.parse(Buffer.concat(parts).toString("utf8")||"{}")); }catch(e){ resolve({}); }
    });
    req.on("error",function(){ resolve({}); });
  });
}

function dataUrlToBuffer(s){
  s=String(s||"");
  var comma=s.indexOf(",");
  if(!/^data:/i.test(s) || comma<0) return null;
  var header=s.slice(5,comma);               // كل اللي بعد data: وقبل الفاصلة (ممكن يكون فيه ;codecs=opus)
  var data=s.slice(comma+1);
  var isB64=/;base64/i.test(header);
  var mime=(header.split(";")[0]||"").trim() || "audio/webm";  // نسيب الـcodecs بره
  var buf=isB64?Buffer.from(data,"base64"):Buffer.from(decodeURIComponent(data),"utf8");
  return {buf:buf, mime:mime};
}
function extFor(mime){
  if(/mp4|m4a|aac/i.test(mime)) return "mp4";
  if(/mpeg|mp3/i.test(mime)) return "mp3";
  if(/wav/i.test(mime)) return "wav";
  if(/ogg/i.test(mime)) return "ogg";
  return "webm";
}

module.exports = async function(req,res){
  res.setHeader("Cache-Control","no-store");
  res.setHeader("Access-Control-Allow-Origin","*");
  res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers","Content-Type");
  if(req.method==="OPTIONS"){ res.statusCode=204; return res.end(); }
  var send=function(status,obj){ res.statusCode=status; res.setHeader("Content-Type","application/json; charset=utf-8"); res.end(JSON.stringify(obj)); };
  if(req.method!=="POST") return send(405,{error:"method"});
  var denied=auth(req);
  if(denied) return send(denied,{error:"unauthorized"});

  var KEY=process.env.OPENAI_API_KEY;
  if(!KEY) return send(503,{need_key:true, error:"no_key"});
  var ANTHROPIC=process.env.ANTHROPIC_API_KEY;

  var b=await readBody(req);
  if(b.__big) return send(413,{error:"too_large"});

  var history=Array.isArray(b.history)?b.history.slice(-8).filter(function(m){
    return m && (m.role==="user"||m.role==="assistant") && typeof m.content==="string";
  }).map(function(m){ return {role:m.role, content:String(m.content).slice(0,500)}; }):[];

  try{
    // ١) سمع: تفريغ الصوت
    var heard="", serr="";
    if(b.audio){
      var a=dataUrlToBuffer(b.audio);
      if(a && a.buf && a.buf.length>800){
        var fd=new FormData();
        fd.append("file", new Blob([a.buf],{type:a.mime}), "clip."+extFor(a.mime));
        fd.append("model", STT_MODEL);
        fd.append("language","ar");
        fd.append("prompt","كلام طفل صغير بالعربي المصري عن الأرقام: واحد اتنين تلاتة أربعة خمسة ستة سبعة تمانية تسعة عشرة.");
        var sr=await fetch("https://api.openai.com/v1/audio/transcriptions",{
          method:"POST", headers:{Authorization:"Bearer "+KEY}, body:fd
        });
        if(sr.ok){ var sj=await sr.json(); heard=(sj.text||"").trim(); }
        else { serr="stt "+sr.status; }
      } else { serr="clip small "+((a&&a.buf&&a.buf.length)||0); }
    }

    // ٢) رد ذكي — Claude (أنثروبيك) أولاً، وإلا OpenAI كاحتياطي
    var userTurn;
    if(heard){ userTurn = heard; }
    else if(b.nudge){ userTurn = who("[{child} ماردّش بصوت واضح. بلاش ترحيب تاني — كمّل الدرس بنفسك بلطف: كرّر الرقم الحالي بطريقة مختلفة أو اتقدّم خطوة صغيرة، وشجّعه يعدّ معاك. وحُط وسم [عدد:N] للرقم.]"); }
    else if(b.greet || (!history.length)){ userTurn = who("[بداية المحادثة: سلّم على {child} باختصار مرة واحدة، وابدأ فوراً بأول رقم (واحد) مع تفاحة واحدة وشجّعه يعدّ. وحُط [عدد:1].]"); }
    else { userTurn = "كمّل معايا."; }
    var reply="", by="none", cerr="";
    if(ANTHROPIC){
      try{
        var ar=await fetch("https://api.anthropic.com/v1/messages",{
          method:"POST",
          headers:{"x-api-key":ANTHROPIC,"anthropic-version":"2023-06-01","content-type":"application/json"},
          body:JSON.stringify({ model:CLAUDE_MODEL, max_tokens:200, thinking:{type:"disabled"}, system:SYSTEM,
            messages: buildClaudeMsgs(history, userTurn) })
        });
        if(ar.ok){
          var aj=await ar.json(), txt="";
          if(aj && Array.isArray(aj.content)){ for(var k=0;k<aj.content.length;k++){ var bl=aj.content[k]; if(bl && bl.type==="text" && bl.text) txt+=bl.text; } }
          reply=txt.trim();
          if(reply) by="claude";
          else cerr="claude empty "+((aj&&aj.stop_reason)||"")+" ["+((aj&&aj.content&&aj.content.map(function(c){return c&&c.type;}).join(","))||"")+"]";
        }
        else { cerr="claude "+ar.status+" "+(await ar.text().catch(function(){return"";})).slice(0,120); }
      }catch(e){ cerr="claude "+(e&&e.message||e); }
    }
    if(!reply){
      var messages=[{role:"system",content:SYSTEM}].concat(history);
      messages.push({role:"user",content:userTurn});
      var cr=await fetch("https://api.openai.com/v1/chat/completions",{
        method:"POST",
        headers:{Authorization:"Bearer "+KEY,"Content-Type":"application/json"},
        body:JSON.stringify({model:CHAT_MODEL, messages:messages, max_tokens:120, temperature:0.7})
      });
      if(cr.ok){ var cj=await cr.json(); reply=((cj.choices&&cj.choices[0]&&cj.choices[0].message&&cj.choices[0].message.content)||"").trim(); if(reply) by="openai"; }
    }
    if(!reply){ reply=who("أهلاً يا {child}! أنا بندق. تحب نعدّ مع بعض؟ رقم واحد! [عدد:1]"); by="fallback"; }

    // استخرج وسم [عدد:N] عشان الشاشة في بطن بندق تعرضه، وشيله من الكلام المنطوق
    var num=null;
    var mnum=/\[\s*عدد\s*:\s*([0-9]{1,2})\s*\]/.exec(reply);
    if(mnum){ var nn=parseInt(mnum[1],10); if(nn>=0&&nn<=10) num=nn; }
    reply = reply.replace(/\[\s*عدد\s*:\s*[0-9]{1,2}\s*\]/g,"").replace(/[*_`#>]+/g,"").replace(/\s{2,}/g," ").trim();

    // ٣) نطق: تحويل الرد لصوت — صوت طفل صغير فرحان لبندق
    var audioUrl=null, terr="";
    try{
      var tr=await fetch("https://api.openai.com/v1/audio/speech",{
        method:"POST",
        headers:{Authorization:"Bearer "+KEY,"Content-Type":"application/json"},
        body:JSON.stringify({model:"gpt-4o-mini-tts", voice:"coral", input:reply.slice(0,400),
          response_format:"mp3",
          instructions:who("اتكلّم بصوت طفل صغير حقيقي وطبيعي جداً وإنساني مش آلي خالص: دافئ وفرحان وحنون زيّ صاحب ل{child}، صوت طفولي رفيع شويّة، بإيقاع كلام طبيعي فيه حماس ولعب، بالعربي المصري، وكلمات واضحة وبطيئة شويّة.")})
      });
      if(!tr.ok){ terr="tts1 "+tr.status; // fallback لو الموديل الجديد مش متاح
        tr=await fetch("https://api.openai.com/v1/audio/speech",{
          method:"POST",
          headers:{Authorization:"Bearer "+KEY,"Content-Type":"application/json"},
          body:JSON.stringify({model:TTS_MODEL, voice:TTS_VOICE, input:reply.slice(0,400)})
        });
      }
      if(tr.ok){
        var ab=Buffer.from(await tr.arrayBuffer());
        if(ab.length>0 && ab.length<3*1024*1024) audioUrl="data:audio/mpeg;base64,"+ab.toString("base64");
      } else { terr+=" tts2 "+tr.status; }
    }catch(e){ terr="tts "+(e&&e.message||e); }

    return send(200,{heard:heard, reply:reply, audio:audioUrl, num:num, by:by, cerr:cerr, serr:serr, terr:terr});
  }catch(e){
    return send(502,{error:"brain", detail:String(e&&e.message||e).slice(0,200)});
  }
};
