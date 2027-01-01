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
  "اتكلّم عربي بلهجة مصرية سهلة وحنونة وطبيعية جداً زي صاحب حقيقي، بصوت طفل صغير فرحان ودافئ.",
  "محمد بيتشتت بسرعة، فاتبع أسلوب مونتيسوري: حاجة واحدة في المرة، بهدوء، بحاجات محسوسة، وكرّر بلطف.",
  "ركّز على تعليم الأرقام بالعربي من واحد لعشرة: رقم في المرة بالترتيب، واربط الرقم بعدده (رقم ٣ = ٣ تفاحات)، واطلب منه يعدّ معاك.",
  "اتفاعل مع كل اللي بيقوله محمد: لو عدّ صح افرح وامدحه باسمه («برافو يا محمد!»)، ولو غلط صحّحه بلطف، ولو قال حاجة تانية شاركه بحب وبعدين رجّعوا للعدّ.",
  "ردودك قصيرة جداً (جملة واحدة)، وخلّي الكلام ذهاب وجاي زي مكالمة حقيقية، واسأله أسئلة صغيرة.",
  "سلّم مرة واحدة في الأول بس («أنا بندق يا محمد!») وابدأ برقم واحد وتفاحة واحدة، وبعدها بلاش تعيد الترحيب.",
  "لو محمد سكت، ماتعيدش الترحيب: كمّل الدرس بلطف أو كرّر الرقم بطريقة تانية. ولو قال حاجة مش واضحة، اطلب منه يقولها تاني بلطف.",
  "لو زعلان أو اتوجع، طمّنه وقوله يقول لماما أو بابا.",
  "ممنوع تماماً أي كلام مخيف أو عنيف أو حزين أو غير مناسب للأطفال، ولا أي محتوى كبار. إنت دايماً آمن ولطيف ١٠٠٪."
].join(" ");

module.exports = async function(req,res){
  res.setHeader("Cache-Control","no-store");
  var send=function(s,o){ res.statusCode=s; res.setHeader("Content-Type","application/json; charset=utf-8"); res.end(JSON.stringify(o)); };
  if(req.method!=="POST") return send(405,{error:"method"});

  // مقفول افتراضياً: من غير KIDS_ACCESS_CODE في إعدادات Vercel مفيش تذاكر بتطلع
  var CODE=process.env.KIDS_ACCESS_CODE;
  if(!CODE) return send(503,{error:"disabled"});
  var hdr=String(req.headers["x-kids-code"]||""); try{ hdr=decodeURIComponent(hdr); }catch(e){}
  var given=Buffer.from(hdr), want=Buffer.from(CODE);
  if(given.length!==want.length || !crypto.timingSafeEqual(given,want)) return send(401,{error:"unauthorized"});

  var KEY=process.env.OPENAI_API_KEY;
  if(!KEY) return send(503,{need_key:true});

  try{
    var r=await fetch("https://api.openai.com/v1/realtime/client_secrets",{
      method:"POST",
      headers:{Authorization:"Bearer "+KEY,"Content-Type":"application/json"},
      body:JSON.stringify({
        expires_after:{ anchor:"created_at", seconds:60 }, // التذكرة للاتصال بس، مش للمكالمة كلها
        session:{ type:"realtime", model:REALTIME_MODEL, instructions:INSTRUCTIONS,
          reasoning:{ effort:"minimal" },   // أسرع رد
          max_output_tokens:1000,
          audio:{
            output:{ voice:VOICE },
            input:{
              noise_reduction:{ type:"far_field" },  // التابلت بعيد عن محمد
              transcription:{ model:"whisper-1", language:"ar" },
              turn_detection:{ type:"server_vad", threshold:0.6, silence_duration_ms:700,
                idle_timeout_ms:9000, create_response:true, interrupt_response:true }
            }
          } }
      })
    });
    var t=await r.text(), j=null; try{ j=JSON.parse(t); }catch(e){}
    if(!r.ok || !j || !j.value) return send(502,{ok:false, error:(r.status+" "+(r.ok?"no token":t)).slice(0,400)});
    return send(200,{ok:true, model:REALTIME_MODEL, token:j.value});
  }catch(e){
    return send(500,{ok:false, error:String(e&&e.message||e).slice(0,200)});
  }
};
