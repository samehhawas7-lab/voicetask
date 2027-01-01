#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""مولّد صفحات المصحف المصوَّر: ٦٠٤ صفحات، كلُّ كلمةٍ في سطرها كما طُبعت.

الأسطر من بيانات quran.com لطبعة المجمّع (كلّ كلمةٍ برمزها وآيتها ورقم
سطرها)، وفيها علامةُ الوقف مع كلمتها لا تنفصل عنها. ثمّ تُمتحن بشاهدٍ
آخر: أسطرُ المصحف مضبوطةُ الطرفين فعروضُها من الخطّ نفسِه متساوية.

ولا يُكتب الناتج إن اختلّ شيء: كلُّ آيةٍ مرّةً في صفحتها، وكلُّ رمزٍ له
شكلٌ في خطّ صفحته، و١٥ سطراً لكلّ صفحة (و٨ للمزخرفتين).

الاستعمال:
  qcf-pages-gen.py <data.json> <مجلد الخطوط woff2> <quran.json> <pages.json> <الناتج.json>
  data.json من حزمة npm: @kmaslesa/holy-quran-word-by-word-full-data@1.0.6
"""
import sys, json, os
from fontTools.ttLib import TTFont

# موضعان وضعت فيهما البياناتُ رمزاً في آخر سطرٍ وهو أوّلُ الذي يليه:
# كلمةٌ في ٤٤٣، وعلامةُ السجدة في ٤٥٤. يزيد السطرُ بها ١٩٪ و٥٪ وينقص ما
# بعده، وبنقلها تستوي الصفحة كلُّها إلى أقلّ من نصفٍ في المئة
MOVE = {443: 12, 454: 11}              # الصفحة ← ترتيبُ سطر النصّ فيها
EVEN = 0.955                           # ما دونه سطرٌ قصيرٌ في الورق فيُوسَّط

def main():
    src, fonts, qj, pj, out = sys.argv[1:6]
    K = json.load(open(src, encoding="utf8"))
    Q = json.load(open(qj, encoding="utf8"))["quran"]
    R = json.load(open(pj, encoding="utf8"))
    at = {(a["chapter"], a["verse"]): i for i, a in enumerate(Q)}
    assert len(K) == len(R) == 604 and len(Q) == 6236
    pages = []; short = []; shown = []
    for p, r in zip(K, R):
        n = p["page"]; assert n == len(pages) + 1
        font = TTFont(os.path.join(fonts, "QCF_P%03d.woff2" % n))
        cm = font.getBestCmap(); hm = font["hmtx"]
        want = [(a["chapter"], a["verse"]) for a in Q[at[(r[0], r[1])]:at[(r[2], r[3])] + 1]]
        text = [[(w["code_v1"].replace(" ", ""), tuple(map(int, w["parentAyahVerseKey"].split(":")))) for w in l["words"]]
                for l in p["ayahs"]]
        if n in MOVE:
            i = [k for k, l in enumerate(text) if l][MOVE[n] - 1]
            t, k = text[i].pop()
            if t[:-1]: text[i].append((t[:-1], k))
            text[i + 1].insert(0, (t[-1], k))
        lines = []; seen = []; sura = None
        nxt = [k[0] for k in want if k[1] == 1]          # السورُ التي تبدأ هنا
        for l, words in zip(p["ayahs"], text):
            kind = l["metaData"].get("lineType")
            if kind == "start_sura":
                sura = nxt.pop(0) if nxt else want[-1][0] + 1   # عنوانٌ في ذيل الصفحة لسورة التالية
                lines.append({"h": sura, "b": 0}); continue
            if kind == "besmellah":
                if lines and "h" in lines[-1]: lines[-1]["b"] = 1
                else: lines.append({"b": 1}); nxt and nxt.pop(0)
                continue
            seg = []; width = 0
            for t, k in words:
                for c in t:
                    assert ord(c) in cm, (n, hex(ord(c)))
                    width += hm[cm[ord(c)]][0]
                if seg and (seg[-1]["s"], seg[-1]["a"]) == k: seg[-1]["t"] += t
                else: seg.append({"s": k[0], "a": k[1], "t": t})
                if not seen or seen[-1] != k: seen.append(k)
            assert seg, n
            lines.append({"g": seg, "w": width})
        assert seen == want, n
        shown += seen
        rows = sum(1 if "g" in l else ("h" in l) + l.get("b", 0) for l in lines)
        assert rows == (8 if n < 3 else 15), (n, rows)
        mw = max(l["w"] for l in lines if "g" in l)
        e = {"p": n, "font": "QCF_P%03d.woff2" % n, "u": font["head"].unitsPerEm, "mode": "qcf", "lines": lines, "mw": mw}
        if n < 3: e["c"] = 1                             # المزخرفتان أسطرُهما موسَّطة
        else: short += [(n, round(l["w"] / mw, 2)) for l in lines if "g" in l and l["w"] < mw * EVEN]
        pages.append(e)
    assert len(shown) == len(set(shown)) == 6236
    # عنوانُ كلّ سورةٍ مرّة، وبسملةٌ لكلٍّ إلا الفاتحة (آيتُها) والتوبة
    hs = [l["h"] for p in pages for l in p["lines"] if "h" in l]
    assert hs == list(range(1, 115)), hs
    assert sum(l.get("b", 0) for p in pages for l in p["lines"]) == 112
    # علامةُ وقفٍ لا تبدأ سطراً، وما قصُر من الأسطر معروفٌ معدود
    assert len(short) <= 10, short
    json.dump({"note": "صفحاتُ مصحف المدينة بخطوط المجمّع — الأسطرُ من بيانات quran.com وامتُحنت بعروض الخطوط",
               "pages": pages}, open(out, "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))
    print("٦٠٤ صفحات · الأسطر القصيرة:", short)

if __name__ == "__main__": main()
