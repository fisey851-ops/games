# Accounts + leaderboard on Google (about 5 minutes, free)

The game keeps all accounts and scores in a **Google Sheet**. A small **Google Apps Script** attached to that sheet
is the server: the game sends it requests, it reads and writes the sheet. Nobody but you can open the sheet.

## Steps
1. Open [sheets.new](https://sheets.new) to create an empty Google Sheet, and name it e.g. `Low-Poly Highway - players`.
2. In the sheet: **Extensions -> Apps Script**. Delete everything in `Code.gs` and paste the whole of
   [`backend/google-apps-script.gs`](google-apps-script.gs). Save (disk icon).
3. At the top choose the function **`setup`** and press **Run**. Google asks for permission:
   **Review permissions -> your account -> Advanced -> Go to (project) -> Allow**. A `players` tab appears in the sheet.
4. **Deploy -> New deployment -> gear icon -> Web app**:
   * Execute as: **Me**
   * Who has access: **Anyone** (needed so players' browsers can reach it; they still can't see the sheet)
   * press **Deploy** and copy the **Web app URL** (`https://script.google.com/macros/s/.../exec`).
5. Paste it into [`js/config.js`](../js/config.js) as `google: '...'`, commit, and the game is on Google.

Check it works: open the Web app URL in a browser. You should see `{"ok":true,"service":"Low-Poly Highway 3D",...}`.
`<URL>?fn=leaderboard` shows the current top list.

## Changing the script later
Edit the code, then **Deploy -> Manage deployments -> pencil -> Version: New version -> Deploy**.
This keeps the same URL. ("New deployment" would make a new URL that you would have to paste into `config.js` again.)

## Moving players over from Supabase
The sheet uses the same columns as the old Supabase `players` table, and login codes are hashed the same way, so old
codes keep working: in Supabase open **Table Editor -> players -> Export -> CSV**, then in the Google Sheet select
cell **A2** of the `players` tab and use **File -> Import -> Upload -> Replace data at selected cell** (untick
"convert text to numbers, dates and formulas"). Delete the extra header row if one was imported.

## Good to know
* **Lost codes can't be recovered** (only the hash is stored). To let someone start again, delete their row.
* **Cheating:** `submit_run` rejects impossible scores and unknown cars. To remove a bad entry, edit or delete the row.
* Nicknames are 3-16 letters, numbers, spaces and `_ . -`. There is no profanity filter, so check the sheet now and then.
* The leaderboard is cached for 30 seconds, so a new record can take up to half a minute to show up there.
* Free Google accounts allow plenty of requests for a hobby game (tens of thousands a day).
