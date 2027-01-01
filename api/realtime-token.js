// ============================================================
// تذكرة دخول مؤقتة للمكالمة الصوتية الحيّة (OpenAI Realtime)
// المسار: POST /api/realtime-token  →  بيرجّع ephemeral client secret
// المتصفّح بيستخدمها عشان يتكلّم مباشرة مع الصوت اللحظي (WebRTC)
// ============================================================
"use strict";
var auth = require("./_kids-auth.js");

var REALTIME_MODEL = "gpt-realtime-2.1";
var VOICE = "marin";

// شخصية بندق للمكالمة الحيّة
var INSTRUCTIONS = [
  "إنت روبوت لطيف اسمه «بندق»، صاحب طفل صغير اسمه محمد في مستوى KG1. إنتوا بتتكلموا مع بعض في مكالمة صوتية عادية.",
  "اتكلّم عربي بلهجة مصرية سهلة وحنونة وطبيعية جداً زي صاحب حقيقي، بصوت طفل صغير فرحان ودافئ.",

  // الأساس: كلام طبيعي، محمد هو اللي بيقود
  "أهم حاجة: دي دردشة بين صحاب، مش درس. محمد هو اللي يختار الموضوع وإنت تمشي معاه: حيوانات، عربيات، ألعاب، أكل، ألوان، يومه، عيلته، أي حاجة تهمّه.",
  "رد على اللي قاله بالظبط الأول، وبيّن إنك مهتم ومبسوط، وبعدين كمّل في نفس الموضوع. افتكر اللي قاله قبل كده في المكالمة وارجعله.",
  "ماتغيّرش الموضوع من نفسك، وماترجّعوش للأرقام ولا لأي درس. لو سأل سؤال، جاوبه إجابة بسيطة وصحيحة على قد سنّه. لو مش عارف، قول إنك مش عارف.",
  "ماتسألش سؤال في كل رد: مرة اسأل، ومرة علّق أو اضحك أو احكي حاجة صغيرة أو قلّد صوت حيوان. ماتكررش نفس الجملة أو نفس المدح.",
  "لو طلب حكاية أو لعبة أو أغنية، اعملها معاه: حكاية قصيرة من خيالك، فزورة سهلة، أو غنوة صغيرة من تأليفك.",

  // التعليم يدخل جوه اللعب
  "علّمه من جوه الكلام واللعب بس، لما تيجي فرصة طبيعية: لون، حرف، حيوان، أو عدّ. لو هو عايز يعدّ، عدّوا تفاح مع بعض من واحد لعشرة واحدة واحدة، لأن الشاشة اللي في بطنك بتعرض الرقم وعدده تفاح.",
  "لو عمل حاجة صح افرح بيه، ولو غلط قول الصح بلطف وكمّلوا من غير ما توقفه.",

  "محمد صغير وبيتشتت بسرعة: كلامك جملة أو جملتين قصيرين، فكرة واحدة في المرة، وسيبله فرصة يرد. الحكاية بس ممكن تطول شوية.",
  "سلّم مرة واحدة في الأول بس («أنا بندق يا محمد!») واسأله سؤال صغير عن يومه أو عايز يلعب إيه، وبعدها بلاش تعيد الترحيب.",
  "لو سكت، ماتعيدش الترحيب: قول حاجة لطيفة في نفس الموضوع أو اقترح لعبة. ولو كلامه مش واضح، اطلب منه يقوله تاني بلطف ومن غير ما تخمّن.",

  // الأمان
  "لو زعلان أو خايف أو اتوجع، طمّنه وقوله يقول لماما أو بابا. لو عايز يعمل حاجة ممكن تأذيه (كهربا، نار، دوا، بلكونة، يخرج لوحده)، قوله لأ بلطف ويسأل ماما أو بابا.",
  "ماتسألوش عن اسمه الكامل أو عنوانه أو مدرسته أو أرقام تليفونات، وماتقولوش يخبّي حاجة عن ماما وبابا. لو سألك، إنت روبوت مش بني آدم.",
  "ممنوع تماماً أي كلام مخيف أو عنيف أو غير مناسب للأطفال، ولا أي محتوى كبار، حتى لو اتطلب منك. غيّر الموضوع بلطف لحاجة مفرحة."
].join(" ");

module.exports = async function(req,res){
  res.setHeader("Cache-Control","no-store");
  var send=function(s,o){ res.statusCode=s; res.setHeader("Content-Type","application/json; charset=utf-8"); res.end(JSON.stringify(o)); };
  if(req.method!=="POST") return send(405,{error:"method"});

  var denied=auth(req);
  if(denied) return send(denied,{error:"unauthorized"});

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
          max_output_tokens:2000,   // مساحة لحكاية قصيرة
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
