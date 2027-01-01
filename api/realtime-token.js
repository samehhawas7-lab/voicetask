// ============================================================
// تذكرة دخول مؤقتة للمكالمة الصوتية الحيّة (OpenAI Realtime)
// المسار: POST /api/realtime-token  →  بيرجّع ephemeral client secret
// المتصفّح بيستخدمها عشان يتكلّم مباشرة مع الصوت اللحظي (WebRTC)
// ============================================================
"use strict";
var crypto = require("crypto");

var REALTIME_MODEL = "gpt-realtime-2.1";
var VOICE = "marin";

// شخصية بندق للمكالمة الحيّة
var INSTRUCTIONS = [
  "إنت روبوت لطيف اسمه «بندق»، صاحب ومدرّس لطفل صغير اسمه محمد في مستوى KG1.",
  "اتكلّم عربي بلهجة مصرية سهلة وحنونة وطبيعية جداً زي صاحب حقيقي، بصوت فرحان ودافئ.",
  "محمد بيتشتت بسرعة، فاتبع أسلوب مونتيسوري: حاجة واحدة في المرة، بهدوء، بحاجات محسوسة، وكرّر بلطف.",
  "ركّز على تعليم الأرقام بالعربي من واحد لعشرة: رقم في المرة بالترتيب، واربط الرقم بعدده (رقم ٣ = ٣ تفاحات)، واطلب منه يعدّ معاك.",
  "اتفاعل مع كل اللي بيقوله محمد: لو عدّ صح افرح وامدحه باسمه («برافو يا محمد!»)، ولو غلط صحّحه بلطف، ولو قال حاجة تانية شاركه بحب وبعدين رجّعوا للعدّ.",
  "ردودك قصيرة جداً (جملة واحدة)، وخلّي الكلام ذهاب وجاي زي مكالمة حقيقية، واسأله أسئلة صغيرة.",
  "سلّم مرة واحدة في الأول بس، وبعدها بلاش تعيد «أهلاً يا محمد».",
  "ممنوع تماماً أي كلام مخيف أو عنيف أو حزين أو غير مناسب للأطفال، ولا أي محتوى كبار. إنت دايماً آمن ولطيف ١٠٠٪."
].join(" ");

module.exports = async function(req,res){
  res.setHeader("Cache-Control","no-store");
  var send=function(s,o){ res.statusCode=s; res.setHeader("Content-Type","application/json; charset=utf-8"); res.end(JSON.stringify(o)); };
  if(req.method!=="POST") return send(405,{error:"method"});

  // مقفول افتراضياً: من غير KIDS_ACCESS_CODE في إعدادات Vercel مفيش تذاكر بتطلع
  var CODE=process.env.KIDS_ACCESS_CODE;
  if(!CODE) return send(503,{error:"disabled"});
  var given=Buffer.from(String(req.headers["x-kids-code"]||"")), want=Buffer.from(CODE);
  if(given.length!==want.length || !crypto.timingSafeEqual(given,want)) return send(401,{error:"unauthorized"});

  var KEY=process.env.OPENAI_API_KEY;
  if(!KEY) return send(503,{need_key:true});

  // المحاولة الأساسية: GA /v1/realtime/client_secrets
  try{
    var gaBody={ session:{ type:"realtime", model:REALTIME_MODEL,
      instructions:INSTRUCTIONS,
      audio:{ output:{ voice:VOICE }, input:{ transcription:{ model:"whisper-1" }, turn_detection:{ type:"server_vad" } } } } };
    var r=await fetch("https://api.openai.com/v1/realtime/client_secrets",{
      method:"POST",
      headers:{Authorization:"Bearer "+KEY,"Content-Type":"application/json"},
      body:JSON.stringify(gaBody)
    });
    var t=await r.text(); var j=null; try{ j=JSON.parse(t); }catch(e){}
    if(r.ok){
      var tok=(j&&(j.value||(j.client_secret&&j.client_secret.value)||(j.data&&j.data.value)))||null;
      return send(200,{ok:true, ep:"client_secrets", model:REALTIME_MODEL, token:tok});
    }
    var e1=(r.status+" "+t).slice(0,400);

    // احتياطي: beta /v1/realtime/sessions
    var r2=await fetch("https://api.openai.com/v1/realtime/sessions",{
      method:"POST",
      headers:{Authorization:"Bearer "+KEY,"Content-Type":"application/json","OpenAI-Beta":"realtime=v1"},
      body:JSON.stringify({ model:"gpt-4o-realtime-preview-2024-12-17", voice:"alloy", instructions:INSTRUCTIONS, input_audio_transcription:{model:"whisper-1"}, turn_detection:{type:"server_vad"} })
    });
    var t2=await r2.text(); var j2=null; try{ j2=JSON.parse(t2); }catch(e){}
    if(r2.ok){
      var tok2=(j2&&(j2.client_secret&&j2.client_secret.value))||null;
      return send(200,{ok:true, ep:"sessions", model:"gpt-4o-realtime-preview-2024-12-17", token:tok2});
    }
    return send(502,{ok:false, e1:e1, e2:(r2.status+" "+t2).slice(0,400)});
  }catch(e){
    return send(500,{ok:false, error:String(e&&e.message||e).slice(0,200)});
  }
};
