# C Quest V4 — Supabase-backed classroom prototype

## Setup
1. Create a Supabase project. Run `schema.sql` in SQL Editor.
2. In Render **Environment**, set `SUPABASE_URL` (project URL), `SUPABASE_SERVICE_ROLE_KEY` (secret, server-only), `SESSION_SECRET` (random 32+ character string), `JUDGE0_URL` (working compiler endpoint). Never place the service-role key in public files or GitHub.
3. Deploy this folder's contents to GitHub, connect to Render, build `npm install`, start `npm start`.
4. Locally create a `users.csv` file following `users.example.csv` (never commit real passwords). With Node 18+ and `npm install`, run `node create_users.js users.csv` with Supabase env vars set locally. Use unique temporary passwords; distribute them privately. Students change password at first login.
5. Visit `/login.html`; faculty accounts redirect to `/faculty.html`.

## Features
- Authenticated login with bcrypt password hashes, 8-hour signed bearer tokens in sessionStorage; first-login password change.
- Supabase persistence for users, quiz attempts/marks, maze/code source submissions, XP, completion, browser events.
- Server-side quiz keys and maze validation; browser cannot award XP directly.
- Faculty-only API endpoints and protected dashboard data. Paste events recorded; they are not proof of misconduct.
- All original 10 maze levels and four quizzes retained.

## Important limitations before graded exams
- This is a pilot, not an exam-grade system. Add login rate limiting, password-reset flow, CSRF/cookie strategy if moving to cookies, session revocation, backup/retention policies, and load testing for 72 simultaneous compiles.
- Judge0 public endpoints can be unavailable. Do not expose compiler credentials in browser. Do not execute arbitrary C on Render's Node host.
- The maze's original intended path is visible in client JavaScript; use per-student server-generated mazes and hidden tests for formal assessment.
- The original Coding Arena only records a run; it does not automatically grade even/odd correctness. Add hidden test cases before assigning marks.
- Custom faculty questions are stored but not automatically rendered in student lessons.
- The Supabase service-role key bypasses RLS: protect it carefully. RLS is enabled with no public policies.
- Existing V3 JSON progress is NOT migrated; V4 starts with new database records.
- Users can still copy code or use another device. Paste-event counts are informational only.
