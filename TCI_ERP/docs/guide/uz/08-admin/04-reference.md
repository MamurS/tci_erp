---
id: admin-reference
title: Risklar, sug‘urtalanuvchi darajalari, shablonlar va demo ma’lumotlar
roles: [admin]
order: 4
---

## {{ui:admin.tabs.risk}}

- IHTT ro‘yxatini yuklash: IHTT PDF fayli e’lon qilinganidek yuklanadi; yuklashdan oldin qaysi mamlakatlar toifasini o‘zgartirishi va bu amaldagi limitli qaysi bayerlarga ta’sir qilishi ko‘rsatiladi. Ro‘yxat 4 oydan eski bo‘lsa, kun tartibida eslatma paydo bo‘ladi.
- Sanksiya ro‘yxatlari: ularni kredit tahlilchilar va administrator yuklaydi, kundalik yangilanish avtomatik ishlaydi.
- Reyting modelining sektor va mamlakat bo‘yicha tuzatishlari, konsentratsiya chegarasi.

## {{ui:rates.title}}

Dastur har kuni soat 06:17 va 16:47 da Markaziy bank kurslarini o‘zi oladi. Ekranda har bir valyutaning amaldagi kursi, uning o‘zgarishi va grafigi ko‘rsatiladi.

- {{ui:rates.refresh}} — Markaziy bankdan darhol so‘rash va o‘tkazib yuborilgan kunlarni yuklash.
- {{ui:rates.manual.open}} — Markaziy bankda kursi yo‘q kun uchun kurs. Amaldagi kursni qo‘lda faqat administrator kiritadi; kredit bo‘limi hisobotni qayta hisoblash uchun o‘tgan sanaga kurs kiritishi mumkin.
- Bayramlarda Markaziy bank kurs belgilamaydi: oxirgilari amalda qoladi.

## {{ui:clientEmails.title}}

Portal sug‘urtalanuvchiga bildirgan narsa uning pochtasiga ham keladi: har besh daqiqada, bir kishiga bitta xat. Shoshilinch narsalar — limit bekor qilindi yoki kamaytirildi, da’vo rad etildi, ma’lumot kerak — hammaga yoziladi; qolganini har kim portalda o‘zi tanlaydi. Portalda o‘qilgan xabarlar va yoqilgunga qadar bo‘lgan voqealar yuborilmaydi.

1. Pochtani ulang. Cloudflare’da: `tci-analytics` xizmati › Settings › Variables and Secrets. `SMTP_PASSWORD` — Secret turi; `SMTP_HOST`, `SMTP_PORT` (465 yoki 587), `SMTP_USERNAME`, `MAIL_FROM`, `MAIL_FROM_NAME`, `MAIL_REPLY_TO` — Text turi. Qiymatlarni pochta xizmatingiz beradi. Ular xizmat qayta ishga tushganda kuchga kiradi: so‘rovlarsiz 10 daqiqadan keyin.
2. {{ui:clientEmails.sender.test}} — xat o‘z manzilingizga keladi. U «Spam»ga tushsa, pochta xizmatidan domen uchun SPF, DKIM va DMARC sozlashni so‘rang.
3. {{ui:clientEmails.state.turnOn}}.

{{ui:clientEmails.log.title}} kimga, nima haqida va qachon xat ketganini ko‘rsatadi. Yetkazilmagan xatni qayta yuborish mumkin. «Yuborilgan» — pochta serveri xatni qabul qilgan degani; kishi uni o‘qigani portaldagi xabarda ko‘rinadi.

## {{ui:admin.tabs.tiers}}

Sug‘urtalangan aylanma va mukofot bo‘yicha bronza, kumush, oltin va platina darajalari chegaralari.

## Shartnoma shablonlari

{{ui:nav.policies}} › {{ui:policies.views.templates}}: mamlakat, til va mahsulot bo‘yicha o‘rniga qo‘yiladigan maydonli .docx fayllar; har bir kalit uchun bitta faol versiya; shablon tahrirlanmaydi — yangi versiya yuklanadi.

## Demo ma’lumotlar

{{ui:nav.admin}} › {{ui:admin.tabs.demo}}: o‘quv to‘plamini yuklash yoki o‘chirish. Demo yozuvlar «DEMO» bilan boshlanadi va foydalanuvchi menyusida demo rejimni yoqqanlarga ko‘rinadi.
