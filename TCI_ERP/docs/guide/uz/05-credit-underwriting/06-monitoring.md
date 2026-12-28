---
id: credit-monitoring
title: Monitoring, muddati o‘tgan qarzlar va limitni bekor qilish
roles: [credit_underwriter, credit_analyst, commercial_underwriter, claims, sales]
pages: ["/overdues", "/overdues/:id"]
order: 6
---

## Qachon foydalaniladi

Limitni qayta ko‘rib chiqish, reytingning yomonlashishi yoki sug‘urtalanuvchidan {{term:noa|muddati o‘tganlik haqida xabarnoma}}.

## Qadamlar

1. {{ui:nav.limits}} › {{ui:limits.views.monitoring}} — e’tibor talab qiladigan narsalar.
2. {{ui:nav.overdues}}: xabarnomani sug‘urtalanuvchi (portalda) yoki xodim topshiradi. Topshirilganda bayerga limit **avtomatik to‘xtatiladi** va bu sug‘urtalanuvchiga darhol ko‘rinadi.
3. Qarzning to‘lanishi xabarnomani {{ui:overdues.statuses.resolved_paid}} sifatida yopadi, lekin limitni **tiklamaydi**: keyingi limit — yangi kredit qarori.
4. Agar qarz kutish davri oxirigacha to‘lanmasa, xabarnoma da’voga o‘tkaziladi.
5. Risk yomonlashdi — {{ui:limits.actions.revoke}}: bu tijorat bosqichi va sotuv oynasini chetlab, sug‘urtalanuvchiga darhol yetib boradi.

## Bayerlar qarzi

{{ui:limits.views.debt}} limitni bayerning haqiqiy qarzi bilan solishtiradi. Summalarni sug‘urtalanuvchi kabinetda ma’lum qiladi; u sizga yuborgan ro‘yxatni o‘zingiz kiritishingiz mumkin — {{ui:debt.enter}}.

- Oxirgi hisobot hisobga olinadi. Unda yo‘q bayer — «{{ui:debt.silent}}», nol emas.
- {{ui:debt.filters.over}} — sug‘urtalanuvchi bilan bog‘lanish uchun sabab: limitdan ortiq qism sug‘urtalanmagan. U {{ui:limits.views.signals}} ga ham tushadi.
- {{ui:debt.filters.low}} — sug‘urtalanuvchiga zararsiz kamaytirsa bo‘ladigan limit.
- Shu summa bayer kartasida, dosyeda va «{{ui:entities.actions.setLimit}}» shaklida ham ko‘rinadi.

Qarz — ma’lumot, qoida emas: u hech narsani taqiqlamaydi va limitni o‘zi o‘zgartirmaydi.

## Dastlabki belgilar

{{ui:limits.views.signals}} amaldagi limiti bor va holati yomonlashgan bayerlarni ko‘rsatadi: ochiq yoki takroriy kechikish, da’vo, sug‘urtalanuvchi ma’lum qilgan muddati o‘tgan qarz, zarar, tushum yoki kapitalning kamayishi, reyting pasayishi, guruhdagi muammo, mamlakat yoki sektorning yomonlashishi, bir nechta sug‘urtalanuvchining bir vaqtda ko‘proq so‘rashi. Barcha polislar hisobga olinadi, shuning uchun alohida sug‘urtalanuvchi bilmaydigan narsa ham ko‘rinadi.

1. Qatorni bosing. Chapda nima yuz bergani, har bir yozuv o‘z manbasiga olib boradi.
2. Javobni tanlang: {{ui:limits.signals.outcomes.keep.title}}, {{ui:limits.signals.outcomes.watch.title}} (qayta ko‘rish kunini belgilang) yoki {{ui:limits.signals.outcomes.cut.title}} — shunda bayer limitlari ochiladi, qaror o‘sha yerda qabul qilinadi.
3. Sababini yozing.

Bayer yangi hodisa yuz berganda yoki belgilangan kuni ro‘yxatga qaytadi. {{ui:limits.signals.levels.note}} javob talab qilmaydi. «{{ui:limits.signals.levels.act}}» va «{{ui:limits.signals.levels.watch}}» uchun kun tartibiga vazifa tushadi; javob uni yopadi. Kredit anderrayteri javob beradi, kredit tahlilchi shu belgilarni ko‘radi. Belgining o‘zi limitni o‘zgartirmaydi va qarorni taqiqlamaydi.

## Natija

Limitni bekor qilish yoki yangi qaror tarixning yangi qatorlari sifatida yoziladi; oldingi qarorlar o‘zgarmaydi.

## Ko‘p uchraydigan xatolar

- **Limitni bekor qilish allaqachon jo‘natilgan tovarlar qoplamasini ham olib tashlaydi deb o‘ylash.** Qoplash jo‘natish sanasida o‘sha paytda amalda bo‘lgan qaror bo‘yicha baholanadi.
