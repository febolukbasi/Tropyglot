/* =========================================================================
   TROPYGLOT CONFIGURATION
   -------------------------------------------------------------------------
   The site works right after uploading it to GitHub, but two free add-ons
   unlock its full power. See README.md for a step-by-step guide.

   1. WORKER_URL  → automatic YouTube subtitles, fast translation,
                    video recommendations and (optional) AI questions.
   2. SUPABASE_*  → real accounts that work on every device and a
                    worldwide leaderboard. Without it, accounts are saved
                    in the visitor's browser only.
   ========================================================================= */

export const CONFIG = {
  // Example: 'https://tropyglot.your-name.workers.dev'
  WORKER_URL: 'https://tropyglot.troperianofficial.workers.dev/',

  // Example: 'https://abcdefghijkl.supabase.co'
  SUPABASE_URL: '',
  // The "anon" / "publishable" key (safe to put in a website). NEVER the service_role / secret key.
  SUPABASE_ANON_KEY: '',

  // Optional. Only used when no Worker is set. Adding any email address raises
  // the free MyMemory translation limit from 5,000 to 50,000 characters per day.
  MYMEMORY_EMAIL: '',

  // Optional. Where the "Feedback" form sends messages when Supabase is not set up (opens the visitor's email app).
  FEEDBACK_EMAIL: '',
};
