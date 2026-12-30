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


## v0.5.1 fast path | 30 December 2026

**Source of truth:** The latest verified PDF/JSON in \`EJ Resume > Master Resume\`, not a sample fixture or a generated job draft. Import a prepared JSON directly using the existing Master picker or local file input; source PDF imports attempt dated role and bullet extraction and fail visibly with a JSON fallback when mapping is unreliable. The reviewed master may be remembered by the authorized Drive file ID, version and checksum. The browser checks the revision again when it has access. Personal master facts are never committed to public code.

**Typical use for the next job:** Restore prior Google access when supported by the browser, reuse selected Tracker/Master/folder IDs, choose an open tracker job, check its actual posting and Gate 1, click **Run job**, review the suggested requirements and bullet omissions, inspect the two-page PDF and DOCX, approve the final files with the existing review checkbox and save the package to EJ Resume. Confirmed file IDs and posting checksum are written to the existing \`Folio files\` row. Gate 2 remains pending. No employer application is submitted or marked Applied; no Drive sharing change is made.

**Layout:** 10 pt body, 10.5 pt role titles with inline dates, 12 pt section headings, a roughly 1.16 line-height, margins around 0.6 in, merged repeated-company headings, matching PDF and DOCX paragraph/group boundaries. Overflow reports the page, excess points and lowest-match bullet suggestions. The tool never fabricates or silently removes source material. Two-page regression tests use an 11-role, 22-bullet fictional profile. The authoritative 2026-12-29 v2 source PDF and the currently prepared draft actually contain **21 bullet markers**, not 22; do not invent a 22nd bullet. Verify any newer source before asserting a 22-bullet personal master.

**Posting intake:** Qualification sections are highlighted; overview, benefits, headers and application instructions are classified as Instruction. **Mark other lines as Instruction** handles the low-value review work in one action. Only reviewed requirements contribute to coverage. Candidate keyword overlaps are suggestions, not automatic proof of qualifications.

**Tailoring:** Job-specific headline, summary, skills and bullet selections are stored on the job, not in the master. Reordering or changing these preserves Gate 1 and previously reviewed requirements, but requires renewed document visual approval. A material master revision requires Gate 1 again, while unchanged requirement decisions and eligible bullet IDs are retained.

**Google access:** The app persists only public OAuth settings, the user's voluntary email hint and Picker-granted file/folder IDs. It does not store bearer tokens. A best-effort Google Identity Services access-token request with an empty consent prompt may restore access. Consent can still recur if Google requires it, the browser blocks silent requests or authorization was revoked; this cannot be guaranteed away in a static GitHub Pages site. The app reopens Picker only on a verified missing/forbidden selected file (403/404) or explicit Choose action. The \`drive.file\` scope is per selected file; choosing a folder does not automatically grant unlimited visibility to its contents.

**Agent interface:** Stable data-agent selectors for job, posting, Gate 1, requirement type/status/evidence/review, bullet picks, final file approval and save package. A compact local JSON status exposes job, master revision, reviewed coverage, two-page fit and saved IDs in a single read, without résumé text or tokens. Blocking native alert/confirm dialogs were replaced by in-page notifications and confirmation controls.

**Verification boundary:** CI uses synthetic sources, independent PDF/Word parsers, LibreOffice two-page conversion and a mocked two-job Chromium workflow. The signed-in user's Google consent, actual Drive links, actual Microsoft Word pagination, and real employer ATS acceptance require real-world validation. Do not mark these as tested merely because CI passes.
