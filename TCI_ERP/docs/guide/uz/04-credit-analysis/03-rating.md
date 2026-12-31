---
id: analysis-rating
title: Reyting: hisoblash, tasdiqlash, qo‘lda belgilangan reyting
roles: [credit_analyst, credit_underwriter]
order: 3
---

## Qachon foydalaniladi

Bayerda reyting yo‘q, yangi hisobot keldi yoki reyting eskirgan.

## Qadamlar

1. Tashkilot kartochkasi › {{ui:entities.tabs.rating}} › hisoblash. Raqamlar kartochkadan olinadi, natija o‘zi saqlanadi va uni qo‘lda o‘zgartirib bo‘lmaydi. Reyting va ADTni darhol belgilash ham mumkin: kartochka tepasidagi {{ui:entities.actions.setRating}} va {{ui:limits.adt.actions.set}} tugmalari. Model {{term:recommended-grade|tavsiya etilgan reyting}} va {{term:recommended-limit|tavsiya etilgan limitni}} omillar bo‘yicha taqsimot bilan beradi. Limit uchtadan eng kichigi: bayer moddiy kapitalining ulushi, uning yetkazib beruvchilar oldidagi qarzi ulushi va shu reyting uchun yuqori chegara. Zarar, foyda, tushum yoki kapitalning kamayishi, auditsiz hisobot va egalari kartochkaga kiritilmagan erkin zonadagi kompaniya uni kamaytiradi.
2. **O‘zgarishsiz tasdiqlash** — {{ui:rating.confirmation.confirm}}. Reytingni hisoblagan xodim uni o‘zi tasdiqlamaydi.
3. **O‘z reytingingiz** — {{term:scorecard|baholash kartasini}} tuzing: to‘rt blok (umumiy, kapital va qarz, foyda va zarar, to‘lov intizomi), har birida subreyting, vazn va standart sabab. Har bir reyting ostida uning raqami ko‘rsatilgan. Tizim raqamlarni vaznlarga ko‘paytirib, o‘rtachasini ko‘rsatadi; yarim qiymat yomonroq reytingga tegishli; yakuniy reyting undan faqat mos yo‘nalishdagi sabab bilan farq qilishi mumkin. Shakl qoralama bilan ochiladi: subreytinglar model hisobi yoki oldingi baho bo‘yicha, to‘lov intizomi bizning bayer bilan tajribamiz bo‘yicha, sabablar va asoslash faktlar bo‘yicha. Asoslash majburiy. Hisobot ko‘rsatkichlari va to‘lov tajribasi blokning o‘zida ko‘rinadi; reyting va sabab bosib tanlanadi, baholab bo‘lmaydigan blok o‘tkazib yuboriladi. Natija o‘ng tomonda qayta hisoblanadi.
4. Tasdiqlash yo‘nalishini tanlang:
   - **o‘zim tasdiqlayman** — reyting darhol kuchga kiradi (agar sizda baholash ham, tasdiqlash ham huquqi bo‘lsa);
   - **hamkasbga** — nomlangan hamkasbga yoki reytinglarni tasdiqlaydigan istalgan kishiga;
   - **vakolat darajalari bo‘yicha** — darajadan darajaga qo‘mitagacha {{term:escalate|yuqoriga yo‘naltirish}}.
5. Hisobotsiz {{term:manual-rating|qo‘lda belgilangan reytingni}} taklif qilish mumkin — majburiy sabab bilan. Qo‘lda belgilangan reytingda tavsiya etilgan limit yo‘q, shuning uchun unga asoslangan avtoqaror bo‘lmaydi.

## Natija

{{term:grade|Reyting}} kuchga kiradi — va u bilan limitlar bo‘yicha qarorlar vakolati hisoblanadigan {{term:rating-band|reyting diapazoni}}.

Shkalada Allianz Trade (sobiq Euler Hermes) kabi o‘nta reyting bor, har birining 1 dan 10 gacha raqami bor:

| Reyting | Raqam | Ma’nosi | Son | Ball |
|---|---|---|---|---|
| A1 | 1 | Istisno darajada | 1.0–1.4 | 0–25 |
| A2 | 2 | Juda kuchli | 1.5–2.4 | 25–30 |
| A3 | 3 | Kuchli | 2.5–3.4 | 30–38 |
| B1 | 4 | Yaxshi | 3.5–4.4 | 38–46 |
| B2 | 5 | O‘rtacha | 4.5–5.4 | 46–55 |
| C1 | 6 | Kuzatuvda | 5.5–6.4 | 55–65 |
| C2 | 7 | Zaif | 6.5–7.4 | 65–75 |
| D1 | 8 | Muammoli | 7.5–8.4 | 75–85 |
| D2 | 9 | Bankrotlik arafasida | 8.5–9.4 | 85–100 |
| D3 | 10 | Bankrot | 9.5–10 | — |

Reyting yonida hamma joyda son ko‘rsatiladi: «B2 · 4.6» — B1 ga yaqin, «B2 · 5.4» — C1 ga yaqin. Reytingni inson belgilagan bo‘lsa, bu to‘rt blokning vaznlar bo‘yicha o‘rtachasi; model hisoblagan bo‘lsa — ballning oraliqdagi o‘rni. Qo‘lda o‘zgartirilgan yakuniy reyting o‘z raqami bilan ko‘rsatiladi: «C1 · 6.0».

D3 defolt, tugatish yoki bankrotlik yuz berganini bildiradi: uni inson qo‘yadi, hisob-kitob bilan berilmaydi. Ball 85 dan yuqori bo‘lsa, D2 ni model o‘zi qo‘yadi.

Reyting ishonchli tashkilotlarni ishonchsizlaridan qanchalik ajratishi bankrotlik bo‘yicha ochiq ma’lumotlarda tekshirilgan (AQSh va Polsha, 122 ming hisobot). Keyingi yilda bankrot bo‘lganlar ulushi:

| Reyting | AQSh | Polsha |
|---|---|---|
| A1–A2 | 0,2% dan kam | 1% |
| A3 | 0,05% | 1,4% |
| B1–B2 | 0,1–0,2% | 2–2,5% |
| C1 | 0,5% | 5% |
| C2 | 1,4% | 11% |
| D1–D2 | 3% | 32% |

Foizlar emas, pog‘onalar tartibi muhim: bular boshqa bozorlar. Bankrotliksiz kechikkan to‘lovlarni bu ma’lumotlar ko‘rsatmaydi.

## Ko‘p uchraydigan xatolar

- **«Hisoblash paytida ma’lumotlar o‘zgardi».** Kimdir shu daqiqada hisobotni yoki kartochkani tuzatgan. Hech narsa saqlanmadi — qayta hisoblang.
- **Guruh reytingidan yuqori reyting.** Guruhning reytingi bo‘lsa, ishtirokchining reytingi undan yaxshi bo‘lishi mumkin emas: tizim hisoblangan reytingni pasaytiradi va undan yuqori taklifni rad etadi.
- **Bitta bayer bo‘yicha ikkita taklif.** Bitta bayer uchun faqat bitta kutilayotgan reyting taklifi bo‘lishi mumkin.
