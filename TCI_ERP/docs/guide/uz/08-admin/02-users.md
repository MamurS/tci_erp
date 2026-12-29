---
id: admin-users
title: Foydalanuvchilar va rollar
roles: [admin]
pages: ["/admin"]
order: 2
---

## Qachon foydalaniladi

Yangi xodim, vazifalar o‘zgarishi, unutilgan parol, bloklanish.

## Qadamlar

1. {{ui:nav.admin}} › {{ui:admin.tabs.users}}.

{{shot:admin-users}}

2. Rollar: bittasini yoki bir nechtasini belgilang. Mijoz roli boshqa hech bir rol bilan birlashtirilmaydi. Foydalanuvchi bir vaqtda bitta rolda ishlaydi va ish maydonlari orqali almashadi — agar siz rollarni birlashtirmagan bo‘lsangiz.

   **{{ui:admin.roleGrouping.title}}** (ro‘yxat ustidagi karta): {{ui:admin.roleGrouping.options.separate.title}}, {{ui:admin.roleGrouping.options.credit.title}} yoki {{ui:admin.roleGrouping.options.underwriting.title}}. Kichik jamoada ishlarni birlashtiring: xodim birlashtirilgan blokdagi barcha rollarida birdaniga, bitta ish maydonida ishlaydi. Rollar yetishmasa, oynada kimga berishni belgilang.
3. Kredit tahlilchiga «katta» belgisini qo‘yish mumkin — u guruh reytinglarini belgilaydi va ichki mamlakat toifalarini tasdiqlaydi.
4. Xodimning rahbari, bloklash va blokdan chiqarish, parolni tiklash (foydalanuvchi kirishda vaqtinchalik parolni almashtiradi).
5. Yangi foydalanuvchini {{ui:provisioning.createUser}} tugmasi yaratadi. Vaqtinchalik parol bir marta ko‘rsatiladi — uni ishonchli yo‘l bilan bering. Mijozni sug‘urtalanuvchi kartochkasidagi {{ui:entities.tabs.access}} yorlig‘idan taklif qilish qulayroq.
6. **Xodim ketmoqda.** Avval vazifalarini o‘zi topshirsin: {{ui:nav.agenda}}. Keyin uning menyusida {{ui:provisioning.disable}} bandini tanlang: kirish darhol yopiladi. Vazifalar qolgan bo‘lsa, har bir bo‘lim uchun hamkasb tanlanadigan oyna ochiladi; shu oyna menyuda ham bor — {{ui:admin.handOver.action}}. Tasdiqlash bosqichlari topshirilmaydi: ularga vakolati bor boshqa xodim javob beradi.

## Natija

Foydalanuvchi o‘z rollarining ish maydonlarini ko‘radi.

## Ko‘p uchraydigan xatolar

- **Nimanidir «tuzatish» uchun o‘zingizga biznes rolini berish.** Biznes amallarini bo‘limlar xodimlari bajarishi kerak: to‘rt ko‘z qoidasi shunday saqlanadi.
