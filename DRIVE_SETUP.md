# Folio v0.5 | Saving approved résumés to EJ Resume

Default destination: [EJ Resume](https://drive.google.com/drive/folders/16jqZSE0HfeDCG4tTGlYsCekPaw_XG67-), folder ID \`16jqZSE0HfeDCG4tTGlYsCekPaw_XG67-\`. This is the **parent application-resume folder**, not the \`Master Resume\` subfolder.

## First use on Pages

Enable Drive, Picker and Sheets in a single Cloud project. In Posting open Set up Google Drive and Sheets, enter the browser identifiers, save setup, connect as the personal owner and select EJ Resume. Choose the original tracker and a JSON, DOCX or PDF directly inside Master Resume. Google grants access per selected item. Confirm the source is the latest verified version. Review all fields and check each approved bullet. A remembered review is unencrypted on this browser. New Drive revisions require review again. Use Choose another master for a replacement file ID. Never enter a client secret.

The operation supplies exact Job ID, URL, Posting, Requirements and Screening questions in Folio intake. Leave answers out. Load tracker jobs checks blank statuses and archives. Ambiguous IDs or mismatched URLs stop selection. Verify live eligibility and duplicates before Proceed. Review evidence, inspect the PDF and Word proof and confirm saving. Folio files records verified links by ID and revision only. If the row changes, refresh and recheck the job. Retry Save after an interruption. Verify any partial files before changing browsers. Manual JSON import/export and local downloads work without Sheets.

## What saves, and when

Folio never uploads a fictional example. For a real posting, confirm the operation's Gate 1, load only an actual verified master source, review each mandatory job requirement, reach at least 50% reviewed core requirements, correct blocking ATS warnings, and inspect the generated two-page résumé. When you check the visual confirmation, Folio can save the **PDF**, **editable DOCX**, and **private handoff JSON** if you have already connected a permitted folder and left Auto-save enabled. You can use **Save approved package now** instead.

The handoff records the exact job key, approved source revision, requirement evidence, saved PDF/DOCX links, and **Gate 2 PENDING**. Saving files is **not** permission to apply, send an email, share links with an employer, change a job status, or invent qualifications. Never auto-replace an existing master résumé.

## Easiest computer option: Google Drive for desktop

1. Install and sign into Google Drive for desktop using your account, and confirm **EJ Resume** is available as a synced folder on this computer.
2. In a Chromium-based desktop browser, run the private local Folio or open the public Folio. Under Posting, choose **Choose synced Drive folder on this computer**, then select the exact synced **EJ Resume** folder and grant read/write permission.
3. Leave **Auto-save approved exports** checked. After you finish both reviews, the browser writes the three files into the chosen local folder; Google Drive for desktop handles syncing. The browser cannot independently verify that a local folder truly syncs to the remote Google folder. Inspect the target Drive folder before relying on it. On unsupported phones/browsers, use direct Google OAuth instead.

No Google Cloud project is needed for this local sync option. Browsers may ask for folder permission again in later sessions.

## Direct Google Drive cloud upload from Folio (web or localhost)

This **requires a one-time Google Cloud setup** because a public web page cannot inherit ChatGPT's connected Google Drive access.

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create or select your own Google Cloud project and enable **Google Drive API** and **Google Picker API**. Configure an OAuth consent screen and add your own Google account as a test user if the app is in Testing.
2. Create an **OAuth Client ID** of type **Web application**. Add these Authorized JavaScript origins: \`https://edwardfelicia.github.io\` and \`http://127.0.0.1:8746\`. These are origins: no \`/folio/\` path or trailing slash.
3. Create an **API key** restricted to those origins, and to Google Picker API if Google Cloud supports that restriction. Copy the numeric Google Cloud **Project Number** (not Project ID).
4. In Folio's Review → Automatic saving, paste the Web **Client ID**. Click **Connect Google Drive** and approve Google's \`drive.file\` scope. Under the advanced folder setup, paste the **API key** and **Project Number**, click **Choose EJ Resume in Google Picker**, and pick the exact EJ Resume folder. The picker must return folder ID \`16jqZSE0HfeDCG4tTGlYsCekPaw_XG67-\`; any other selection is rejected.
5. Approve a real résumé's final review. The PDF, DOCX and handoff are uploaded to that folder; Folio displays confirmed Drive file links. Repeat Google sign-in if the temporary access token expires.

**Do not enter a Google Client Secret.** Client IDs, browser API keys and numeric project numbers are public identifiers; API keys must be origin-restricted. OAuth access tokens stay in memory only, not localStorage, code or the public GitHub repository. The app requests the narrow \`drive.file\` scope, not unrestricted Drive access. Folder access can still fail if the provider has not authorized the existing folder; if so, use Google Picker or the synced-folder option. Google may require extra verification of your OAuth consent screen before use beyond its listed test users. No code can bypass that approval.

The local Python renderer remains available at \`http://127.0.0.1:8746\`, while the hosted browser renderer runs at \`https://edwardfelicia.github.io/folio/\`. Only JavaScript and browser capabilities are available to the static hosted site. The PDF and DOCX browser exports are checked with synthetic fixtures, but individual employer ATS parsers and Microsoft Word versions must still be inspected.

## ChatGPT Job Application Operation (no website OAuth setup)

For résumé packages built in ChatGPT through the connected Google Drive account, the operation should upload PDF/DOCX immediately **after job-specific Gate 1 and final visual/source review**, using the authenticated Drive connector's \`upload_file\` to the exact folder ID above. The operation reads back returned file IDs and links, preserves existing files, stores a compact Gate 2 handoff, and never submits or edits the tracker without the existing approval. This route does **not** use the browser's OAuth client, Google Picker or synced desktop folder.

## Privacy, fallback and troubleshooting

- Only final reviewed PDFs, DOCXs and the private application handoff are uploaded. The unreviewed personal master source, full browser draft store, credentials and Google tokens are not pushed into public code or uploaded as source-library JSON.
- The EJ Resume folder already has account-level sharing permissions. Folio does **not** change those permissions; anyone already authorized for that folder may access uploaded files.
- Browser-saved job drafts use ordinary **unencrypted localStorage**. Use a personal device/browser, and avoid shared computers.
- PDF and DOCX import on the website loads pinned open-source PDF.js/Mammoth browser parsers **from third-party CDNs on demand**. They process the selected file in the browser, but externally hosted scripts are a software supply-chain consideration. For maximum isolation, work locally or import TXT/JSON instead.
- HTTP 401: reconnect Google. HTTP 403/404: the selected folder or OAuth permission is insufficient; choose the exact folder using Picker. Browser downloads blocked: use the alternative export or local synced folder and share the content-free diagnostic JSON from the v0.4 diagnostics menu.
- A saved package can never be considered **applied**. Gate 2 must authorize the exact final files/link/answers, and the application tracker updates only after verified employer submission.
