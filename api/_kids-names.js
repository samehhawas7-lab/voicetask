// اسم الطفل وبابا والمستوى من إعدادات Vercel، مش في الكود لأن المشروع عام
"use strict";
var NAMES = {
  child: process.env.KIDS_CHILD_NAME || "صاحبي",
  parent: process.env.KIDS_PARENT_NAME || "بابا",
  level: process.env.KIDS_CHILD_LEVEL || "الحضانة"
};
module.exports = function(text){ return text.replace(/\{(child|parent|level)\}/g,function(_,k){ return NAMES[k]; }); };
