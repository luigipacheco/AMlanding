# Animaquina Web IDE beta signup

The page at /beta/ sends one request to Google Apps Script. A valid new signup is saved to a private Google Sheet before the Discord link appears on screen. A repeat signup gets the same response without an additional row. The form does not verify email ownership, send email or enroll anyone in Discord.

## Update the existing deployment for terms acceptance

Publish the updated form first. Check that the page shows the review panel and two unchecked boxes. The old script accepts the new form but only records email consent. To require and record terms acceptance on the server, replace Code.gs in the existing project, save, then choose **Deploy → Manage deployments → Edit → New version → Deploy**. Keep the same web app URL and script properties. The existing sheet needs no setup or new columns.

The form sends `beta-v2` only when the tester checks the terms box. The updated script requires that version and email consent. It stores both in the Consent column with a UTC timestamp. Existing rows remain unchanged until the same address signs up again and accepts the terms. Repeated submissions for the same version preserve the first acceptance time. This records what the form submitted without verifying who owns the email address.

If the terms change, update the text in `_includes/beta-terms.html`, the checkbox value in `beta/index.html`, the TERMS constant in Code.gs and the test fixture together. Keep the corresponding published text in Git history.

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
