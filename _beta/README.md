# Animaquina Web IDE beta signup

The page at /beta/ sends one request to Google Apps Script. A valid new signup is saved to a private Google Sheet before the Discord link appears on screen. A repeat signup gets the same response without an additional row. The form does not verify email ownership, send email or enroll anyone in Discord.

## Deploy the signup script

1. Open your existing beta Apps Script project or start one from **Extensions → Apps Script** in a new private Google Sheet. Replace Code.gs with this folder’s Code.gs and save it. Do not use the wedding project.
2. Under **Project Settings → Script properties**, add **DISCORD_URL** with your complete Animaquina invite. Use a direct https://discord.gg/ invite without query parameters. Keep the Sheet and the script editor private.
3. Run **setup** in the editor and authorize spreadsheet access. It uses the saved SHEET_ID first, then a bound spreadsheet if available. A standalone project with no saved ID creates **Animaquina Web IDE Beta Testers** in Drive. Open the link in the execution log and confirm the **Web IDE beta** tab has six columns. Running setup again reuses the saved spreadsheet.
4. Select **Deploy → New deployment → Web app**. Choose **Execute as me** and **Who has access → Anyone** so visitors can submit without Google sign-in. Only the web app endpoint should be accessible to visitors. Copy the deployed URL ending in **/exec**.
5. Set **beta_signup_url** in the site's _config.yml to that URL. Leave the Discord invite and the spreadsheet ID out of the public site. The deployed web app URL is public. Restart Jekyll after changing the config. The unconfigured page displays a contact option and stays out of the homepage navigation.
6. Preview the site and submit an address you control at **/beta/?src=ig_petal**. Confirm one row with source ig_petal, a working Join Discord button and a copyable invite. Submit again with uppercase letters and check there is still just one row. Test signed out. If the browser cannot read the JSON response, check the deployment permissions and /exec URL. A successful test must display the link.
7. The public site serves the master branch at www.animaquina.com. After publishing, test **https://www.animaquina.com/beta** on a phone. GitHub Pages normalizes the directory path to /beta/.

## Operations

- Replace DISCORD_URL in Script properties to rotate the invite. Deploy a new version of the existing web app after changing Code.gs.
- Keep access to the signup data limited to the beta team. Review the consent text and retention period before launch. A shared invite can be forwarded. Use Discord moderation and monitor submissions for spam.
- To run the offline checks, use `node _beta/test.cjs` from the repository root. These checks simulate Google services and send no traffic.
