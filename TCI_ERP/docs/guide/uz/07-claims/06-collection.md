---
id: claims-collection
title: Bayerdan qarzni undirish
roles: [claims, commercial_underwriter, credit_underwriter]
pages: ["/claims/collection/:caseId"]
order: 5
---

## Qachon ishlatiladi

Biz qoplama to‘ladik va pulni qaytarmoqchimiz yoki bayer to‘lamayapti va da’vodan oldin harakat qilish kerak.

## Ishni ochish

1. Da’voni yoki xabarnomani oching → {{ui:collection.open.submit}}.
2. Kim undirishini ko‘rsating: bizning bo‘lim, tashqi firma yoki sug‘urtalanuvchi.
3. Keyin nima va qaysi kungacha qilinishini yozing.

Xabarnoma bo‘yicha ochilgan ish da’vo topshirilganda unga o‘zi o‘tadi.

## Ishni olib borish

Barcha ishlar shu yerda: {{ui:nav.claims}} → {{ui:collection.views.collection}}. Yuqorida harakat kerak bo‘lganlari turadi.

1. {{ui:collection.step.title}}: xat, qo‘ng‘iroq, sudga ariza, sud qarori. Bosqich va keyingi qadam ham shu yerda belgilanadi.
2. Qadam portalda ko‘rinishi kerak bo‘lsa, {{ui:collection.step.shared}} belgisini qo‘ying. Qolganini faqat xodimlar ko‘radi.
3. {{ui:collection.plan.title}}: to‘lovlar soni va birinchi kun, qolganini tizim hisoblaydi. Kelishuvdan keyin tushgan pul to‘lovlarni tartib bilan yopadi.
4. {{ui:collection.costs.title}}: davlat boji, yuristlar, tashqi firma.

## Pulni yozish

- **Ishda da’vo bor.** {{ui:claims.actions.recordRecovery}}: hali qoplanmagan xarajatlar o‘zi qo‘yiladi, qolgani biz va sug‘urtalanuvchi o‘rtasida bo‘linadi.
- **Da’vo hali yo‘q.** Qarzdor sug‘urtalanuvchiga to‘laydi: {{ui:collection.kinds.debtor_paid}} qadamini yozing.

## Da’vo muddati

Tizim eng erta to‘lanmagan muddatdan uch yil hisoblaydi va 90 kun oldin eslatadi. Shartnomaga boshqa huquq qo‘llansa yoki qarzdor qarzni yozma tan olgan bo‘lsa, o‘z sanangizni qo‘ying va asosini yozing. Sanani yurist tekshiradi: tizim faqat eslatadi.

## Ishni yopish

{{ui:collection.close.title}} → qanday tugagani. {{ui:collection.outcomes.paid}} faqat butun summa qaytganda mavjud. Yopilgan ishni qayta ochish mumkin.

## Ko‘p uchraydigan xatolar

- **Firma qabul qilinmayapti.** U sanksiya ostida yoki sanksiya ro‘yxati bilan moslik hali ko‘rib chiqilmagan.
- **Ish allaqachon bor.** Bitta qarz bo‘yicha bitta ochiq ish yuritiladi.
