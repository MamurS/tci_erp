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
3. **O‘z reytingingiz** — {{term:scorecard|baholash kartasini}} tuzing: to‘rt blok (umumiy, kapital va qarz, foyda va zarar, to‘lov intizomi), har birida subreyting, vazn va standart sabab. Har bir reyting ostida uning ballar oralig‘i ko‘rsatilgan (0–100, kichigi yaxshiroq). Tizim tortilgan reytingni hisoblaydi; yakuniy reyting undan faqat mos yo‘nalishdagi sabab bilan farq qilishi mumkin. Asoslash majburiy. Hisobot ko‘rsatkichlari va to‘lov tajribasi blokning o‘zida ko‘rinadi; reyting va sabab bosib tanlanadi, baholab bo‘lmaydigan blok o‘tkazib yuboriladi. Natija o‘ng tomonda qayta hisoblanadi.
4. Tasdiqlash yo‘nalishini tanlang:
   - **o‘zim tasdiqlayman** — reyting darhol kuchga kiradi (agar sizda baholash ham, tasdiqlash ham huquqi bo‘lsa);
   - **hamkasbga** — nomlangan hamkasbga yoki reytinglarni tasdiqlaydigan istalgan kishiga;
   - **vakolat darajalari bo‘yicha** — darajadan darajaga qo‘mitagacha {{term:escalate|yuqoriga yo‘naltirish}}.
5. Hisobotsiz {{term:manual-rating|qo‘lda belgilangan reytingni}} taklif qilish mumkin — majburiy sabab bilan. Qo‘lda belgilangan reytingda tavsiya etilgan limit yo‘q, shuning uchun unga asoslangan avtoqaror bo‘lmaydi.

## Natija

Shkala 1 dan 10 gacha, Allianz Trade (sobiq Euler Hermes) kabi:

| Reyting | Ma’nosi | Ball |
|---|---|---|
| 1 | Istisno darajada | 0–25 |
| 2 | Juda kuchli | 25–30 |
| 3 | Kuchli | 30–38 |
| 4 | Yaxshi | 38–46 |
| 5 | O‘rtacha | 46–55 |
| 6 | Kuzatuvda | 55–65 |
| 7 | Zaif | 65–75 |
| 8 | Muammoli | 75–85 |
| 9 | Bankrotlik arafasida | 85–100 |
| 10 | Bankrot | — |

10 reytingi defolt, tugatish yoki bankrotlik allaqachon yuz berganini bildiradi: uni inson qo‘yadi, hisob-kitob bilan berilmaydi.

{{term:grade|Reyting}} kuchga kiradi — va u bilan limitlar bo‘yicha qarorlar vakolati hisoblanadigan {{term:rating-band|reyting diapazoni}}.

Reyting yonida hamma joyda uning balli ko‘rsatiladi: «5 (47)». Inson belgilagan yoki guruh cheklagan reytingning o‘z balli yo‘q — faqat daraja ko‘rsatiladi.

Reyting ishonchli tashkilotlarni ishonchsizlaridan qanchalik ajratishi bankrotlik bo‘yicha ochiq ma’lumotlarda tekshirilgan (AQSh va Polsha, 122 ming hisobot). Keyingi yilda bankrot bo‘lganlar ulushi:

| Reyting | AQSh | Polsha |
|---|---|---|
| 1–3 | 0,1% dan kam | 1–1,5% |
| 4–5 | 0,1–0,2% | 2–2,5% |
| 6 | 0,5% | 5% |
| 7 | 1,4% | 11% |
| 8–9 | 3% | 32% |

Foizlar emas, pog‘onalar tartibi muhim: bular boshqa bozorlar. Bankrotliksiz kechikkan to‘lovlarni bu ma’lumotlar ko‘rsatmaydi.

## Ko‘p uchraydigan xatolar

- **«Hisoblash paytida ma’lumotlar o‘zgardi».** Kimdir shu daqiqada hisobotni yoki kartochkani tuzatgan. Hech narsa saqlanmadi — qayta hisoblang.
- **Guruh reytingidan yuqori reyting.** Guruhning reytingi bo‘lsa, ishtirokchining reytingi undan yaxshi bo‘lishi mumkin emas: tizim hisoblangan reytingni pasaytiradi va undan yuqori taklifni rad etadi.
- **Bitta bayer bo‘yicha ikkita taklif.** Bitta bayer uchun faqat bitta kutilayotgan reyting taklifi bo‘lishi mumkin.
