# SkillBeacon — Quick setup (Windows)

This version uses **Supabase PostgreSQL through its HTTPS Data API**. There is no MongoDB driver, Atlas IP allowlist, or MongoDB SRV DNS dependency.

## 1. Create the cloud database (one time)
1. Go to https://supabase.com/dashboard and create a project.
2. In your project, open **SQL Editor → New query**.
3. Open the included `supabase-setup.sql`, copy the full SQL, paste it into the SQL Editor, and click **Run** once.
4. Open **Project Settings → API Keys**. Copy the **Project URL** and create/copy a server-side **secret key** whose prefix is `sb_secret_`. Never use the publishable key as the backend secret.

Official key guide: https://supabase.com/docs/guides/getting-started/api-keys

## 2. Configure `.env` (one time)
1. Open `skillbeacon-server/.env` (created by `SETUP-FIRST.bat`).
2. Set `SUPABASE_URL` to the Project URL copied from your project.
3. Set `SUPABASE_SECRET_KEY` to the `sb_secret_...` key. If your project is an older one without new keys, a legacy service-role key is supported using `SUPABASE_SERVICE_ROLE_KEY`, but prefer a current secret key.
4. Generate a JWT secret in the VS Code terminal using:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

5. Put the generated 64-character result after `JWT_SECRET=`. Keep it private and do not use your database password here.
6. Save `.env`. Do not share it, screenshot it, or copy it into the React frontend.

## 3. Install and run
1. Double-click `SETUP-FIRST.bat` once. It installs packages and runs a frontend production build check. Internet access is required while packages install.
2. Complete the `.env` fields when Notepad opens.
3. Confirm you ran `supabase-setup.sql` in the SQL Editor.
4. Double-click `START-SKILLBEACON.bat`. Two terminal windows should open and the browser should open to http://localhost:3000.
5. Check http://localhost:5000/api/health. A successful response includes `"success": true`.
6. Register at least two accounts with different USNs and complementary teach/learn skills to test matching.

You do not need to log into Supabase each time you start SkillBeacon. Once set up, the backend uses the saved `.env` settings over HTTPS.

## Error guide
- `SUPABASE_URL is missing`: check that the file is named `.env`, is in `skillbeacon-server`, and contains `SUPABASE_URL=...`.
- `Invalid API key` or `Invalid JWT`: the key may be copied incorrectly or may belong to a different project. Copy the URL and secret key from the same project.
- `relation public.zones does not exist`: the SQL setup was not run successfully; run `supabase-setup.sql` in SQL Editor.
- `duplicate key`: that USN/email is already registered; use another test account.
- Browser says API request failed: first check that the backend terminal says `SKILLBEACON SERVER READY` and visit `/api/health`.
- Port 3000 is already in use: close the other React/Vite terminal that is using port 3000 and retry.

## Security
The backend secret key bypasses Row Level Security and can access project data. Keep it only in `skillbeacon-server/.env`. If a key or password was ever pasted into chat, rotate it before using the project.
