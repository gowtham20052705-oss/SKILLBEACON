# Install the SkillBeacon visual + profile update safely

This package contains the updated source. It intentionally **does not contain your `.env`**, so your current Supabase credentials are not replaced.

## Replace the files in your current project

1. Download and extract `SkillBeacon-Polished.zip` somewhere convenient, such as Downloads.
2. Open the extracted `SkillBeacon` folder. You should see `skillbeacon-app`, `skillbeacon-server`, and `beacon-firmware` folders, plus new documentation and `android-scanner`.
3. Open your existing project folder: `C:\Users\gowthamm\Desktop\SkillBeacon-Fixed\SkillBeacon`.
4. In the extracted folder, copy **all files and folders inside `SkillBeacon`**. Paste them into your existing project folder. When Windows asks to merge folders or replace files, allow it.
5. **Do not delete or replace** `skillbeacon-server\.env`. The ZIP does not include that file; leave your current one where it is.
6. In VS Code, stop the running backend and frontend terminals with Ctrl+C.
7. Start the backend:

   ```powershell
   cd "$env:USERPROFILE\Desktop\SkillBeacon-Fixed\SkillBeacon\skillbeacon-server"
   npm.cmd run dev
   ```

8. Start the frontend in a second terminal:

   ```powershell
   cd "$env:USERPROFILE\Desktop\SkillBeacon-Fixed\SkillBeacon\skillbeacon-app"
   npm.cmd run dev
   ```

9. Refresh `http://localhost:3000` with Ctrl+R. Log in using an existing account.
10. Click **Edit profile**. Add more than eight skills and save. Reload the page and verify the skills are still listed.

## If the terminal says a package is missing

Do not delete the project. Run `npm.cmd install` in that specific folder only if the terminal says dependencies are missing. Do not share your `.env` or paste the Supabase secret into chat.
