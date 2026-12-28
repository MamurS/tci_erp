---
id: credit-workbench
title: Kredit limitlari: bo‘lim ko‘rinishlari
roles: [credit_underwriter, credit_analyst, sales, commercial_underwriter]
order: 2
---

{{ui:nav.limits}} bo‘limi — kredit bo‘limining ish joyi. Ko‘rinishlar sarlavha ostidagi varaqlar bilan almashtiriladi:

| Ko‘rinish | Nimani ko‘rsatadi |
|---|---|
| {{ui:limits.views.overview}} | Limitlar portfeli: valyutalar, reyting diapazonlari va mamlakatlar bo‘yicha summalar. |
| {{ui:limits.views.queue}} | Hal qilinadigan so‘rovlar: diapazon, UZS dagi summa, «vakolatim doirasida». |
| {{ui:limits.views.inforce}} | Filtrlar bilan amaldagi limitlar reyestri. |
| {{ui:limits.views.debt}} | Bayerlar hozir qancha qarzdor va limitning qancha qismi band: limitdan ortiq, deyarli to‘lgan, deyarli ishlatilmaydi. |
| {{ui:limits.views.signals}} | Limiti bor va holati yomonlashgan bayerlar: kechiktirilgan to‘lovlar, hisobot, reyting, mamlakat, guruh. |
| {{ui:limits.views.monitoring}} | ≤ 30 kunlik va muddati o‘tgan qayta ko‘rib chiqishlar, qarordagidan yomonroq reyting, ochiq xabarnomalar, chegaraga yaqin guruhlar. |
| {{ui:limits.views.groups}} | Guruhlar va ularning limitlari. |
| {{ui:limits.views.authority}} | Diapazonlar bo‘yicha vakolatlaringiz. |
| {{ui:limits.views.auto}} | ADT bo‘yicha avtoqarorlar. «{{ui:nav.ratings}}» bo‘limi bor xodim ularni o‘sha yerda ko‘radi. |

Ko‘rinishlar to‘plami rolga bog‘liq: sotuv va tijorat anderraytingi navbat va reyestrni ko‘radi; kredit tahlilchi — qarorlar navbatisiz tahliliy ko‘rinishlarni.

## Qaror muddati

Navbatdagi {{ui:limits.deadline.decideBy}} ustuni — so‘rov bo‘yicha qaror qabul qilinishi kerak bo‘lgan kun. Muddati eng yaqin so‘rov birinchi turadi, kechikkani qizil rangda ajratiladi. Muddat so‘rov bo‘yicha qaror qabul qilish mumkin bo‘lgan paytdan ish kunlarida hisoblanadi: bayer haqida ma’lumot yig‘ilayotganda hisoblanmaydi, yangi summa yoki to‘lov muddati esa uni qaytadan boshlaydi. Kun tartibidagi vazifada ham shu sana turadi.
