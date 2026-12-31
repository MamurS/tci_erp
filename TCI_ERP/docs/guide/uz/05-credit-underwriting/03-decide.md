---
id: credit-decide
title: Limit so‘rovi bo‘yicha qaror
roles: [credit_underwriter]
pages: ["/limits/:id"]
order: 3
---

## Qachon foydalaniladi

Limit so‘rovi kredit qarorini kutmoqda.

## Qadamlar

1. So‘rovni oching: o‘ngda — bayer, uning reytingi, tavsiya etilgan limit, boshqa amaldagi limitlar, guruh, ochiq xabarnomalar. Profil ostidagi {{ui:limits.dossier.title}} qarshi va yoqlovchi dalillarni, muddati o‘tgan qarzlar va da’volarni, uch yillik hisobotni hamda oldingi qarorlarni jamlaydi. Bu — qoidalar asosidagi maslahat, qaror emas.
2. {{ui:limits.actions.startReview}} tugmasini bosing — so‘rov {{ui:limits.statuses.under_review}} holatiga o‘tadi.
3. {{ui:limits.actions.decide}} tugmasini bosing: shakl o‘ngda ochiladi, so‘rov, bayerning hisoboti, reytingi va oldingi qarorlari esa yonida qoladi — so‘rov ustidagi bo‘limlarni almashtiring. Shakl tizim qoralamasi va asoslashi bilan to‘ldirilgan: uni tuzating, tasdiqlang yoki {{ui:decisions.draft.clear}} tugmasini bosing. Qaror — {{ui:limits.outcomes.approved}}, {{ui:limits.outcomes.partial}} yoki {{ui:limits.outcomes.declined}}. Qisman tasdiqlashda summani tugma bilan oling (so‘rov ulushi, tavsiya etilgan limit, amaldagi limit) yoki kiriting. Muddat — {{ui:limits.decide.untilReview}}, 3, 6 yoki 12 oy yoxud o‘z sanalaringiz. Standart shartlar bir bosishda qo‘shiladi, matnini o‘zgartirish mumkin. Summa ostida qaror so‘rovga, vakolatingizga va guruh limitiga nisbatan qanday ekani darhol ko‘rinadi.
4. Qarorni shaklning pastidagi tugma bilan yozing. Agar UZS dagi summa reyting diapazoni uchun vakolatingizdan yuqori bo‘lsa, qaror yozilmaydi: tizim {{ui:limits.validation.send}} ni taklif qiladi ({{link:credit-authority}} ga qarang).
5. Agar qaror {{term:group-limit|guruh limitidan}} oshsa, so‘rov {{ui:limits.statuses.escalated}} holatiga o‘tadi, kredit bo‘limi esa vazifa oladi.

## So‘rovsiz limit belgilash

Bayerni o‘zingiz qayta ko‘rib chiqsangiz, so‘rov kerak emas.

1. Bayer kartasida {{ui:entities.actions.setLimit}} tugmasini yoki {{ui:entities.tabs.limits}} bo‘limida polis qatoridagi {{ui:limits.set.change}} tugmasini bosing.
2. Sug‘urtalanuvchi va polisni tanlang. Polis bo‘yicha ochiq so‘rov bo‘lsa, qaror shu so‘rov bo‘yicha qabul qilinadi: shakl sizni o‘sha yerga olib boradi.
3. Yangi limit, to‘lov muddati, amal qilish muddati va sababni kiriting. O‘ngda amaldagi va tavsiya etilgan limit, vakolatingiz, guruh limiti va bayer haqidagi ma’lumotlar turadi.
4. Vakolat doirasida limit darhol belgilanadi; undan yuqorisi uchun {{ui:limits.validation.send}}. Yuqori turuvchi hamkasb rad etsa, amaldagi limit o‘zgarmaydi.
5. Shu yerda amaldagi limitni bekor qilish ham mumkin: {{ui:limits.actions.revoke}}.

Tarixda bunday qaror «{{ui:limits.set.ownInitiative}}» deb belgilanadi. Sug‘urtalanuvchi so‘rovni emas, limitning o‘zini ko‘radi.

## Natija

Qaror o‘zgarmaydi: yangi qaror oldingisini almashtiradi, butun tarix ko‘rinadi. Tasdiqlash tijorat bosqichi va sotuv oynasiga ketadi; rad etish — darhol.

## Ko‘p uchraydigan xatolar

- **Kamaytirish sotuv oynasidan o‘tishini kutish.** Kamaytirish va {{ui:limits.actions.revoke}} sug‘urtalanuvchiga darhol yetib boradi.
- **Reytingsiz qaror qabul qilish.** Baho bo‘lmasa, reyting diapazoni «reytingsiz» bo‘ladi va u bo‘yicha vakolat odatda eng kichik.
