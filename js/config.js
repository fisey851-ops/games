/* Online backend settings.
 * google: the Web app URL of the Google Apps Script from backend/google-apps-script.gs (see backend/GOOGLE-SETUP.md).
 *         When it is set, accounts and the leaderboard live in your Google Sheet.
 * url / key: the old Supabase backend, only used while google is empty (can be deleted after the switch).
 * All empty -> local demo mode (accounts and leaderboard stay in this browser). */
window.LPH_CONFIG = {
  google: '',   // e.g. 'https://script.google.com/macros/s/AKfy.../exec'
  url: 'https://mqgurxkofckeruzhmlai.supabase.co',   // e.g. 'https://abcdefgh.supabase.co'
  key: 'iLPJsHP7Tw_oZ8gvsk52eg_YC7ndAWP',   // e.g. 'eyJhbGciOi...' (anon / public key)
};
