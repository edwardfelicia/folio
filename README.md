# Folio v0.4 | Résumé builder

**Web app:** https://edwardfelicia.github.io/folio/  
**Local app:** \`http://127.0.0.1:8746\` after running \`Start.cmd\` on Windows.  
**Default reviewed résumé destination:** [EJ Resume](https://drive.google.com/drive/folders/16jqZSE0HfeDCG4tTGlYsCekPaw_XG67-) on Google Drive.  
**Development handoff:** [Folio handoff](https://docs.google.com/document/d/17BMi-dTgPNXDumagR_axfT8axwwZCRFfdJWk3sNYBy4/edit).  
**Application SOP:** [Job Application Operation](https://docs.google.com/document/d/1GyFNDZxypB-4th49Sco9Ic8f68xuktCjGaK4IgmmxCY/edit).

## What it does

- Produces ATS-readable **two-page PDF** and **editable DOCX** files in the browser, without sending résumé text to a rendering API. When launched locally, the existing private Python renderer remains the first choice.
- Opens an **unapproved master import draft** from PDF, DOCX, TXT, or the source JSON template. PDF.js and Mammoth are loaded on demand for document extraction. Text extraction is not fact verification; inspect source dates and every imported statement. Source bullet approvals require affirmative human review.
- Compares job requirements with a stable-ID evidence library, separates must-haves/preferences/application instructions, flags incomplete mandatory claims, applies only **reviewed** evidence to the 50% rule, and audits the generated text for headings and selected/unapproved bullets.
- Preserves old drafts, resets Gate 1 when a source or posting changes, warns about duplicate jobs already saved in the local browser, and exports a compact private handoff with Gate 2 **PENDING**.
- Shows version \`v0.4.0\` near the top-right and allows download of a **content-free local diagnostic report** when browser downloads fail.
- Can automatically save a reviewed PDF, DOCX and private handoff to **EJ Resume** after one-time Google authorization or selection of a Google Drive for desktop synced folder. No application is auto-sent.

## Start the full local version

Install Python 3.12 or 3.13, then from this repository on Windows:

    py -m venv .venv
    .venv\Scripts\python -m pip install -r requirements.txt
    .venv\Scripts\python server.py --open

Keep the terminal open; stop with Ctrl+C. Download or pull current main before launching because an existing ZIP does not auto-update. The GitHub Pages site runs static browser code and does not need a Python server.

## Typical application flow

1. Open a **real posting** and run the [Job Application Operation](https://docs.google.com/document/d/1GyFNDZxypB-4th49Sco9Ic8f68xuktCjGaK4IgmmxCY/edit) eligibility and tracker checks. Receive **Gate 1 Proceed** for that specific job.
2. Import the latest verified master résumé privately. Fix extraction mistakes, review all source wording, preserve stable IDs, and approve evidence with a **new source version**. Never insert an invented date, credential, tool, metric or claim.
3. Select relevant approved bullets. Review requirement-by-requirement evidence, mandatory gaps and ATS warnings. Open both pages in the browser preview.
4. Confirm the actual PDF/DOCX layout, contact details and privacy. After Google or desktop-folder connection, Folio will **auto-save** approved files when this review is confirmed; otherwise use the ordinary download and later Drive connector upload.
5. Present the final files/Drive links, cover letter, and screening answers to the user for **Gate 2**. Do not send or mark Applied until the specific package is approved and employer submission confirmed.

The two gates remain separate. The auto-save is a **filing** step, never a submission, tracker write, permission-sharing change or certification of employer ATS acceptance.

## Drive authorization and permissions

See **[DRIVE_SETUP.md](DRIVE_SETUP.md)** for the exact destination ID, one-time Google Cloud Web OAuth client + Picker setup (restricted \`drive.file\` scope) and the alternative **Google Drive for desktop** folder-save method. The website cannot inherit ChatGPT's Google Drive connector credentials. The connected **ChatGPT Job Application Operation** can upload its generated files to this destination directly without the website's Google OAuth configuration.

## Privacy and limits

The public repository contains fictional demonstration data only. Keep the true master, employer data, source approvals, drafts and secrets out of code and GitHub commits. The browser stores manually saved drafts in **unencrypted localStorage**; use a trusted personal browser. OAuth tokens stay in memory and are not stored or sent to GitHub. Text parsers are open-source scripts loaded from pinned third-party CDN locations only when a PDF/DOCX import is requested; this is a supply-chain trust decision. TXT/JSON imports avoid these parser dependencies.

Browser PDF/DOCX files preserve text order and hanging indents, but different Word versions and employer ATS parsers can still differ. No ATS score guarantees acceptance. The original verified master files and application tracker are not modified by these modules.

## Tests

CI on each pull request runs Node source/review tests, synthetic browser PDF and DOCX round-trip with PDF/Word readers and a LibreOffice two-page check, Python renderer tests, and Chromium smoke checks for local and static web export, master import and 375px screens. Never include personal résumé text in a repository test fixture.
