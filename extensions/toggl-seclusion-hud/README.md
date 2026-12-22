# محراب الصقل — إضافة عدّاد الخلوة لـ Toggl Track (Manifest V3)

إضافة كروم خفيفة تعمل محلياً فوق `https://track.toggl.com/*` بدون استهلاك أي طلبات من حصة Toggl API (0 API calls)، وتعرض:
- شريط **Shadow-DOM** عربي (RTL) بالمحطات الثمانية كل 30 دقيقة (`30د · 1س · 1.5س · 2س · 2.5س · 3س · 3.5س · 4س`).
- تمييز ذهبي تحفيزي وتنبيه قبل بلوغ المحطة القادمة بـ **10 دقائق**.
- تتبّع تلقائي لدمج الاستراحات القصيرة (`micro_break_grace_minutes` بما فيها **ساعة الرمل الممدودة 15د** عند شرائها).
- شارة حيّة (`Badge`) على أيقونة الإضافة تظل ظاهرة حتى عند العمل في تبويبات أخرى.

## طريقة التثبيت (Load Unpacked)
1. افتح Chrome واكتب في شريط العنوان: `chrome://extensions`
2. فعّل وضع المطوّر (**Developer mode**) من الأعلى.
3. اضغط **Load unpacked** واختر المجلد:
   `d:\Ahmed\Projects\cultivation\extensions\toggl-seclusion-hud`
4. ثبّت الإضافة في شريط الأدوات (Pin) وافتح `https://track.toggl.com/timer`.
5. اضغط على أيقونة الإضافة ثم **تحديث** لمزامنة شرائحك وأوزان مشاريعك من `https://cult.medolingo.me/api/hud/config`.
