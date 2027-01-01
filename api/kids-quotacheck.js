// مؤقت: ليه OpenAI بترفض المكالمة؟ طلب صغير جداً، وبيرجّع نوع الغلطة بس
"use strict";
var auth = require("./_kids-auth.js");
module.exports = async function(req,res){
  res.setHeader("Cache-Control","no-store"); res.setHeader("Content-Type","application/json");
  var denied=auth(req); if(denied){ res.statusCode=denied; return res.end("{}"); }
  var H={Authorization:"Bearer "+process.env.OPENAI_API_KEY}, out={};
  async function hit(k,u,o){ try{ var r=await fetch("https://api.openai.com/v1/"+u,o), t=await r.text(), e={}; try{ e=JSON.parse(t).error||{}; }catch(x){}
    out[k]={status:r.status,code:e.code,type:e.type,msg:String(e.message||"").replace(/(sk|org|proj)-[\w*-]+/g,"[id]").slice(0,300),
      limits:Object.fromEntries([...r.headers].filter(function(h){ return /^(x-ratelimit|retry-after)/.test(h[0]); }))}; }catch(e){ out[k]=String(e.message); } }
  var f=new FormData();
  f.set("sdp","v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n"); f.set("session",JSON.stringify({type:"realtime",model:"gpt-realtime-2.1"}));
  await Promise.all([hit("call","realtime/calls",{method:"POST",headers:H,body:f}),
    hit("speech","audio/speech",{method:"POST",headers:Object.assign({"Content-Type":"application/json"},H),body:JSON.stringify({model:"gpt-4o-mini-tts",voice:"marin",input:"hi"})})]);
  res.end(JSON.stringify(out));
};
