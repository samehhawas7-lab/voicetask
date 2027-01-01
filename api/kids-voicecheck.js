// مؤقت: هل الحساب مسموح له بالأصوات المخصّصة؟ طلبات ناقصة عمداً، مابتعملش أي صوت
"use strict";
var auth = require("./_kids-auth.js");
module.exports = async function(req,res){
  res.setHeader("Cache-Control","no-store"); res.setHeader("Content-Type","application/json");
  var denied=auth(req); if(denied){ res.statusCode=denied; return res.end("{}"); }
  var H={Authorization:"Bearer "+process.env.OPENAI_API_KEY}, out={};
  async function hit(k,u,o){ try{ var r=await fetch("https://api.openai.com/v1/audio/"+u,o); var t=await r.text(); out[k]=[r.status,t.replace(/sk-[\w*-]+/g,"[key]").slice(0,400)]; }catch(e){ out[k]=String(e.message); } }
  await Promise.all([hit("list","voice_consents?limit=1",{headers:H}),
    hit("consent","voice_consents",{method:"POST",headers:H,body:new FormData()}),
    hit("voice","voices",{method:"POST",headers:H,body:new FormData()})]);
  res.end(JSON.stringify(out));
};
