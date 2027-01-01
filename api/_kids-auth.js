// قفل خدمات بندق: لازم هيدر x-kids-code يساوي KIDS_ACCESS_CODE (إعدادات Vercel)
// بيرجّع null لو مسموح، أو كود الخطأ: 503 لو الرمز مش متسجّل، 401 لو غلط
"use strict";
var crypto = require("crypto");

module.exports = function(req){
  var code=process.env.KIDS_ACCESS_CODE;
  if(!code) return 503;
  var hdr=String(req.headers["x-kids-code"]||""); try{ hdr=decodeURIComponent(hdr); }catch(e){}
  var given=Buffer.from(hdr), want=Buffer.from(code);
  return (given.length===want.length && crypto.timingSafeEqual(given,want)) ? null : 401;
};
