# לוח מובילים כיתתי

מסך מורה ב-`/`, מסך כיתה למקרן ב-`/display`. המפרט: [docs/plans/2026-12-20-leaderboard.md](docs/plans/2026-12-20-leaderboard.md).

## פיתוח
- `npm install`, ואז להעתיק את `.dev.vars.example` ל-`.dev.vars`
- `npm run dev`: http://localhost:8787
- `npm run check`: טיפוסים, lint ובדיקות

## העלאה לענן (Cloudflare)
1. `npm run deploy`
2. `npx wrangler secret put TEACHER_CODE`: בחירת קוד המורה הראשי. עד שמגדירים אותו אי אפשר להיכנס.

מורים נוספים: המורה הראשי מוסיף אותם בכפתור ״מורים״ ומעביר לכל אחד את הקוד שלו.
