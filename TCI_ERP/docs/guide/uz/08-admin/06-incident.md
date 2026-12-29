---
id: admin-incident
title: Buzib kirish, ma’lumot chiqib ketishi, nosozlik: administrator harakatlari
roles: [admin]
order: 6
---

## Qachon foydalaniladi

Hisobga begona kirdi, xodim ma’lumotlarni olib ketdi, tizim ishlamayapti. Rollar, muddatlar va tayyor xatlar bilan to‘liq reja tizim egasida, qog‘ozda.

## Qadamlar

1. Harakatlarga rahbarlik qiluvchi shaxsga qo‘ng‘iroq qiling. Vaqtni va ko‘rganingizni yozib qo‘ying.
2. {{ui:nav.admin}} › {{ui:admin.tabs.security}}: kerakli odam uchun {{ui:admin.security.sessions.revoke}} tugmasini bosing.
3. {{ui:nav.admin}} › {{ui:admin.tabs.users}}: odam menyusida {{ui:provisioning.resetPassword}} bandini tanlang. Aynan shu qadam ma’lumotlarni **darhol** yopadi, hatto ochiq oynada ham.
4. Shu menyuda {{ui:provisioning.disable}} bandini tanlang — odam qayta kira olmaydi.
5. {{ui:nav.admin}} › {{ui:admin.tabs.security}} › {{ui:accessLog.title}}: nimalar ochilgan, chop etilgan va yuklab olinganini ko‘ring.
6. Yangi hisoblar yoki rollar paydo bo‘lmaganini tekshiring.
7. Topilganlarni rahbarga topshiring. Xato qarorlar va to‘lovlarni bo‘limlar xodimlari bekor qiladi.

## Natija

Begona boshqa hech narsani ko‘rmaydi, izlar saqlangan, holat ko‘lami ma’lum.

## Ko‘p uchraydigan xatolar

- **Faqat hisobni o‘chirib qo‘yish.** Ochiq seans bir soatgacha ishlaydi. Uchala harakat ham kerak.
- **Yozuvlar yoki fayllarni o‘chirish.** Ular tahlil uchun kerak bo‘ladi.
- **Ko‘rish uchun buzilgan hisobga kirish.** Begonaning izlari siznikiga aralashib ketadi.
