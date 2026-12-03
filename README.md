# 🌴 Tropyglot

**Learn any language from any YouTube video.**

Paste a YouTube link and Tropyglot turns it into an interactive lesson:

- 🎬 **Bilingual subtitles** that follow the video. They are translated into *your* language: a Turkish speaker watching a Thai video gets Turkish, not English.
- 👆 **Tap any word** to hear it, see its translation and save it.
- 📝 **Quizzes made from the video**: vocabulary, meaning, fill-in-the-blank, listening, word order, plus optional AI comprehension questions.
- 🎧 **Dictation**: listen to a line, type it, and see exactly which words you missed.
- 🧠 **Smart flashcards** (spaced repetition) for every saved word, with export to CSV/Anki.
- 🎤 **Speaking practice**: repeat each line, get a word-by-word pronunciation score, compare your recording with the original, and **talk with an AI tutor** about the video (it corrects your sentences).
- ✍️ **Alphabets**: hiragana, katakana, ~100 kanji, Hangul, Cyrillic, Greek, Arabic (+Persian), Hebrew, Thai, Devanagari, Georgian and Chinese characters: charts, audio, 5 practice modes, a tracing pad and mastery tracking.
- ✅ **“My answer is correct”** buttons (plus optional AI checking) in quizzes, dictation, speaking and alphabet practice. Accepted answers are remembered and sent to you as feedback.
- 🗣️ **Context-aware translation**: sentences are translated together so “o” becomes “she” when the video is about Elif, plus an optional “Better translation (AI)” button and a ✎ button to fix any line.
- 🔁 **Shadowing tools**: loop a line, auto-pause after each line, slow down, show/hide translation.
- 🧭 **Discover**: recommended videos with subtitles for your languages, level and interests.
- 📈 **Progress**: XP, levels, daily goal, streaks, a 30-day chart, achievements and history.
- 🏆 **Leaderboard** per language, weekly and all-time.
- 👤 **Accounts**, onboarding, settings, dark mode, data export/import.
- 🌍 **Interface in your language**: English, Türkçe, Nederlands and Español are built in. Every other language is translated automatically.
- 📱 Works on phones, tablets and computers. Also works with sample lessons and pasted transcripts (including `.srt` / `.vtt` files).

It is a plain HTML/CSS/JavaScript website with no build step, so it runs on **GitHub Pages for free**.

---

## ⚠️ Important: how subtitles get into Tropyglot

Since 2025/2026, **YouTube blocks websites and cloud servers from reading subtitles** (it requires a security token that only YouTube's own player can make). Your visitors' own browsers are still allowed. So Tropyglot gets subtitles in three ways:

1. **🌴 The Tropyglot button (recommended, free, works on any video with subtitles).** A one-time bookmark button. On any YouTube video, click it and it reads the transcript on the YouTube page in *your* browser and opens the lesson in Tropyglot. Setup page: `your-site/#/button` (also linked in the footer and on the error screen).
2. **The Worker** (Step 2 below) tries to fetch subtitles automatically. Because of YouTube's blocking this often fails. If you add the optional `SUPADATA_API_KEY` (free tier: 100 videos/month), it becomes reliable for those videos.
3. **Paste the transcript** by hand (always works; supports YouTube's “Show transcript” text, `.srt` and `.vtt`).

When automatic loading fails, Tropyglot shows the button instructions right away, so visitors are never stuck.

## How the pieces fit together

| Part | What it does | Required? | Cost |
|---|---|---|---|
| **Website** (this folder) | Everything you see | ✅ Yes | Free (GitHub Pages) |
| **Worker** (`worker/worker.js`) | Fetches YouTube subtitles, translates fast, finds video recommendations, AI questions | Strongly recommended | Free (Cloudflare, 100,000 requests/day) |
| **Supabase** (`supabase/schema.sql`) | Accounts that work on every device + a worldwide leaderboard | Optional | Free tier |

**Why the Worker?** Browsers are not allowed to read YouTube subtitles directly from another website. The Worker is a tiny free helper that does this for you. Without it, the site still works with sample lessons and pasted transcripts, and translation falls back to a free service with a small daily limit.

**Without Supabase**, accounts, progress and the leaderboard are saved in each visitor's own browser. That is fine for trying things out. Add Supabase when you want real accounts and a shared leaderboard.

---

## Step 1 — Put the website on GitHub (about 5 minutes)

1. Create a free account at <https://github.com> and log in.
2. Click the **+** at the top right, then **New repository**.
3. Name it, for example `tropyglot`. Choose **Public**. Click **Create repository**.
4. On the new page, click the link **uploading an existing file**.
5. Open the unzipped `tropyglot` folder on your computer. Select **everything inside it** (`index.html`, `css`, `js`, `assets`, `worker`, `supabase`, `README.md`, …) and drag it into the browser window.
   > Drag the *contents* of the folder, not the folder itself, so that `index.html` ends up at the top level of the repository.
6. Scroll down and click **Commit changes**.
7. Go to **Settings → Pages** (left menu).
8. Under **Build and deployment → Source**, choose **Deploy from a branch**. Branch: **main**, folder: **/ (root)**. Click **Save**.
9. Wait 1–2 minutes and refresh. Your site's address appears at the top, like
   `https://your-name.github.io/tropyglot/`.

🎉 The site now works with sample lessons, pasted transcripts, flashcards, progress and on-device accounts.

---

## Step 2 — Switch on automatic YouTube subtitles (about 5 minutes, free)

1. Create a free account at <https://dash.cloudflare.com/sign-up> and log in.
2. In the left menu, open **Workers & Pages** (under *Compute*), then click **Create** → **Create Worker** (or **Start with Hello World!**).
3. Give it a name, for example `tropyglot`, and click **Deploy**.
4. Click **Edit code**. Delete all the example code on the left.
5. Open `worker/worker.js` from this project in a text editor (Notepad, TextEdit, VS Code…), copy **everything**, and paste it into the Cloudflare editor.
6. Click **Deploy** (top right).
7. Copy your Worker's address. It looks like `https://tropyglot.your-name.workers.dev`.
   Test it: open that address in your browser. You should see `{"ok":true,"name":"tropyglot-worker",…}`.
8. Back on GitHub, open your repository, click `js` → `config.js` → the ✏️ pencil icon (Edit). Paste your address:
   ```js
   WORKER_URL: 'https://tropyglot.your-name.workers.dev',
   ```
   Click **Commit changes**. After a minute, the live site uses it.

> 💡 Want to try before editing files? On your site, go to **Settings → Connections**, paste the Worker URL and click **Save & test**. That only affects your own browser.

### Optional: reliable automatic subtitles (Supadata backup)
YouTube often refuses the Worker (see the note at the top). To make automatic subtitles work without the button, create a free account at <https://supadata.ai> (100 videos per month free, no credit card), copy your API key, and add it to the Worker: **Settings → Variables and Secrets → Add**, type **Secret**, name `SUPADATA_API_KEY`. Deploy. The Worker tries YouTube first and only uses Supadata when YouTube refuses.

**Recommended:** stop other websites from using your Worker. In Cloudflare, open your Worker → **Settings → Variables and Secrets → Add**. Type: *Text*, name `ALLOWED_ORIGINS`, value `https://your-name.github.io` (no trailing slash). Deploy.

### Recommended: switch on the free AI (speaking + better translations)
One free switch powers **speech recognition** (works in every browser, including Opera GX), the **AI conversation partner**, **AI translations** (fixes he/she/it), **AI answer checking** and **AI quiz questions**. It uses Cloudflare Workers AI, which includes 10,000 free units per day (roughly 200 minutes of speech recognition, or about 100 AI requests).

1. In Cloudflare, open your Worker → **Settings** → **Bindings** → **Add binding**.
2. Choose **Workers AI**. Variable name: `AI` (exactly, in capitals). Click **Add binding** / **Deploy**.
3. Re-paste the newest `worker/worker.js` (Edit code → paste → Deploy) if you haven't yet.
4. Check: open `https://your-worker.workers.dev/health`. You should see `"ai":true` and `"stt":true`.

Optional: set a variable `CF_AI_MODEL` to use a different Workers AI model (default `@cf/openai/gpt-oss-20b`).

### Optional: paid AI instead (Anthropic or Gemini)
If you prefer, these keys replace Workers AI for the text features (speech recognition still uses the Workers AI binding). In your Worker → **Settings → Variables and Secrets → Add**, type **Secret**:

- `ANTHROPIC_API_KEY` = a key from <https://console.anthropic.com>, **or**
- `GEMINI_API_KEY` = a key from <https://aistudio.google.com/apikey>

Optionally add `AI_MODEL` to choose a specific model. These services may charge per use, so check their pricing and set a spending limit. Setting `ALLOWED_ORIGINS` (above) matters even more when AI is switched on.

---

## Step 3 — Real accounts & worldwide leaderboard (about 10 minutes, free)

1. Create an account at <https://supabase.com> and click **New project**. Pick a name and a database password (save it somewhere), choose a region near your users, and click **Create**. Wait ~2 minutes.
2. In the left menu open **SQL Editor** → **New query**. Open `supabase/schema.sql` from this project, copy **everything**, paste it in, and click **Run**. You should see *Success*. (Already did this before? Run it again: it is safe and adds the new `feedback` table.)
3. Open **Project Settings → API** (sometimes called **API Keys**). Copy:
   - the **Project URL** (`https://xxxx.supabase.co`)
   - the **anon / public** key (or **publishable** key).
   ⚠️ Never use the `service_role` / secret key in the website.
4. On GitHub, edit `js/config.js` again and fill in:
   ```js
   SUPABASE_URL: 'https://xxxx.supabase.co',
   SUPABASE_ANON_KEY: 'eyJhbGciOi…',
   ```
   Commit.
5. In Supabase, open **Authentication → URL Configuration** and set **Site URL** to your GitHub Pages address (e.g. `https://your-name.github.io/tropyglot/`). This makes confirmation emails link back to your site.
6. Optional: to let people log in right away without confirming their email, go to **Authentication → Sign In / Providers → Email** and turn off **Confirm email**. Supabase's built-in email sender is limited to a few emails per hour, so for a busy site either turn this off or connect your own email service (SMTP) in Supabase.

Done! Accounts now work on any device, and the leaderboard is shared by everyone.

---

## Reading feedback
Learners can press **“My answer is correct”**, fix a translation with ✎, or use **💬 Feedback** in the footer.
- With Supabase: everything arrives in **Supabase → Table Editor → feedback**.
- Without Supabase: set `FEEDBACK_EMAIL` in `js/config.js` so footer messages open the visitor's email app addressed to you. (Answer corrections are then only stored in each visitor's browser.)

## Testing on your own computer (optional)

Browsers block JavaScript modules opened straight from a file (`file://…`), so double-clicking `index.html` shows a blank page. Run a tiny local server instead, from inside the folder:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

---

## Project structure

```
index.html              Page shell
css/styles.css          All styling (light + dark)
js/config.js            ← Your settings (Worker URL, Supabase keys)
js/app.js               Router, header, navigation
js/pages/*.js           Home, Study, Discover, Words/Review, Progress, Leaderboard, Settings, Login/Sign up, Onboarding
js/store.js             Accounts, XP, streaks, words, leaderboard (local or Supabase)
js/services.js          Subtitles, translation, search, speech, caching
js/quiz.js              Quiz generation + player
js/dictation.js         Dictation exercise + forgiving answer matching
js/speaking.js          Speaking practice + AI conversation partner
js/scripts-data.js      Alphabet / character data
js/pages/scripts.js     Alphabet trainer (chart, practice, writing pad)
js/transcript.js        Link parsing, subtitle parsing, word splitting
js/i18n*.js             Interface languages (en, tr, nl, es + automatic)
js/samples.js           Built-in sample lessons
js/bookmarklet.js       The 🌴 Tropyglot button (runs on YouTube pages)
js/pages/helper.js      Button setup page + import page
worker/worker.js        Cloudflare Worker (copy into Cloudflare)
supabase/schema.sql     Database setup (paste into Supabase)
```

### Adding another built-in interface language
Copy `js/i18n-es.js` to e.g. `js/i18n-de.js`, translate the text on the right side, then add it in `js/i18n.js` (`import { DE } …` and `de: DE` inside `BUILTIN`).

### Adding sample lessons
Add an entry to `js/samples.js` with a language code, title, level and a list of sentences.

---

## Good to know

- **Videos need subtitles.** Look for the **CC** icon on YouTube. Auto-generated subtitles work too; Tropyglot merges them into full sentences.
- **If a video's subtitles won't load**, use the 🌴 Tropyglot button on the YouTube page (or paste the transcript). Timestamps are kept, so the lesson still follows the video.
- **The button reads the language that is actually spoken** (it switches YouTube's player to those subtitles for a moment, then switches back). This is what makes Dutch, Turkish and other videos with English subtitles work correctly.
- **Microphone:** the browser asks for permission the first time you record. If you blocked it, click the lock/microphone icon in the address bar.
- **The button remembers your site's address.** If you move the site to a new address, drag the button to your bookmarks bar again.
- The button reads the transcript language YouTube shows. If a video's transcript panel is set to another language (for example English subtitles on a Japanese video), Tropyglot warns you; switch the language in YouTube's transcript panel and click the button again.
- **Translation** uses Google Translate's free web endpoint through your Worker (or MyMemory as a fallback). These are unofficial free services: fine for personal and small projects, but they can change or rate-limit. For a large public site, consider an official translation API.
- **Leaderboard fairness:** XP is recorded from the browser, so a determined user could fake XP. That is normal for a hobby project. Add server-side checks if you need a competitive leaderboard.
- **Privacy:** without Supabase, everything stays in the visitor's browser. With Supabase, learning data is stored in your Supabase project and only the username + XP are public.
- Tropyglot is not affiliated with YouTube or Google.

## License
MIT. See `LICENSE`.
