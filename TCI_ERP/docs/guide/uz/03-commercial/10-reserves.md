---
id: commercial-reserves
title: Zaxiralar
roles: [commercial_underwriter, claims, credit_underwriter, admin]
pages: ["/reserves", "/reserves/:valuationId"]
order: 10
---

## Qachon ishlatiladi

Kompaniya kelgusi to‘lovlar uchun qancha pul ushlab turishi kerakligini bilish va hisobot kuniga hisobni saqlash.

## Ekranda nima bor

| Ilova | Nimani ko‘rsatadi |
|---|---|
| {{ui:reserves.views.overview}} | zaxira qismlari: jami, qayta sug‘urtalovchilar ulushi va bizning qism, oxirgi hisobdan beri o‘zgarish bilan |
| {{ui:reserves.views.claims}} | pul talab qiladigan har bir da’vo va kechikkan to‘lov |
| {{ui:reserves.views.policies}} | hali ishlab topiladigan mukofot va hali xabar berilmagan zararlar |
| {{ui:reserves.views.valuations}} | saqlangan hisoblar va ular yetgan-yetmagani |

## Hisoblashning ikki usuli

| Usul | Qanday hisoblaydi |
|---|---|
| {{ui:reserves.basis.statutory}} | sug‘urta zaxiralari to‘g‘risidagi 1882-son Nizom bo‘yicha: ehtiyotkor, zaxira bilan. Polis tugaguncha butun mukofot zaxirada qoladi |
| {{ui:reserves.basis.estimate}} | amalda qancha to‘lashni kutyapmiz: o‘tgan vaqt, da’volar bahosi va kechikish muddati bo‘yicha |

Farq — nizom talab qiladigan ehtiyot qismi. Kutilayotgan qaytarishlar zaxirani kamaytirmaydi.

## Hisobot kuniga hisob

Hisoblarni tijorat anderrayteri saqlaydi. Chorak tugaganda vazifa «Mening kun tartibim»da paydo bo‘ladi.

1. {{ui:nav.reserves}} → {{ui:reserves.actions.fix}}.
2. Sana va summalarni tekshiring.
3. {{ui:reserves.fix.confirm}}. Hisob boshqa o‘zgarmaydi, uni Excelga chiqarish mumkin.

Xato topilsa, oxirgi hisobni sababini yozib bekor qiling va yangisini qiling.

## Da’vo bahosi

Da’volar xodimi zaxirani da’vo sahifasida aniqlashtiradi: {{ui:reserves.claim.title}} → {{ui:reserves.claim.edit}}. Ehtimol qancha to‘lashimizni, to‘lovdan keyin esa qancha qaytishini yozing. Baho bo‘lmasa, to‘lov hisobi olinadi.

## Ko‘p uchraydigan xatolar

- **Sanaga kurs yo‘q.** Kurs qo‘shilmaguncha hisob saqlanmaydi.
- **Zaxirani sug‘urtalanuvchiga javob deb bilish.** U hech narsani tasdiqlamaydi va rad etmaydi.
- **Taxminlarni yangilamaslik.** Ularni administrator {{ui:nav.admin}} → {{ui:nav.reserves}} bo‘limida o‘zgartiradi.
