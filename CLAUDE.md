# Class leaderboard

Hebrew (RTL) classroom leaderboard: Cloudflare Worker + one Durable Object class (`Board`), one instance per teacher, Vite frontend. The `main` instance also keeps the list of teachers and checks every login.

- `src/shared`: pure logic (scoring, ranking, Rosh Chodesh reminder) and the live-update client. Tests sit beside the code.
- `src/worker`: API, sessions, storage, WebSocket broadcast. `src/teacher`: Preact control screen. `src/display`: projector screen, vanilla TS with Web Animations.
- Run `npm run check` before saying work is done. `npm run dev` builds once and serves on 8787; rerun `npx vite build` after frontend edits.
- `src/photo`: reads a photographed class list in the browser. Photos and full names must never be uploaded; full names live only in the teacher's localStorage (`src/teacher/fullNames.ts`), for search.
- The projector gets only the rows it shows. Keep it that way: student names are private.
- Never deploy without the user's approval.
