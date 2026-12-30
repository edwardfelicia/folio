# Folio | Local résumé builder

After setup, run **Start.cmd** on Windows. Keep the terminal open and visit http://127.0.0.1:8746 in your personal browser. Stop with Ctrl+C. If it is already running, use the existing address. No API key, hosting or GitHub Pages is needed.

For setup use Python 3.12 or 3.13 and install the pinned dependencies in an isolated environment. From the project folder on Windows run

    py -m venv .venv
    .venv\Scripts\python -m pip install -r requirements.txt
    .venv\Scripts\python -m unittest -v
    .venv\Scripts\python server.py --open

## Try it

1. The opening example is fictional. Open Evidence, move a bullet and inspect the PDF pages. Save draft, reload and reopen the saved example.
2. In Review, verify the unsupported SAP line. Check both pages before enabling Download PDF. Sample exports have a Sample prefix.
3. For personal use, choose New job. Complete the posting and record an existing Proceed decision for that specific job. Changing posting fields clears the decision.
4. Open Source library. Use Get template or Edit current JSON. Replace every example field with approved wording from a current master. Give each revision a new version. Keep role IDs and bullet IDs unique. Use newest roles first and Mon YYYY dates. Compare versions, verify and apply. The editor accepts JSON only.
5. Review suggestions manually. Keyword overlap alone cannot verify a claim. Reorder approved bullets, save the draft and inspect both rendered pages. A role must have at least one selected bullet. Reduce content if a role cannot fit.
6. Download the PDF separately from the sensitive report and JSON backup. Keep them outside source control. Save the old spec before changing versions. A new job from a personal draft reuses the profile. A duplicate keeps selections and clears approval.

## Privacy and limits

The server binds only to loopback. The browser sends job data to this server for rendering in memory. Saved drafts use unencrypted browser storage for this origin. Use a trusted browser profile. Clearing site data removes drafts. Download names and collision prompts depend on your browser. Use a private unsynced folder for downloads.

This version uses literal word matching and a supplied headline and summary. It cannot verify source truth, detect every private detail or infer equivalent skills. Never submit sample content. Gate 1 is self-attested. The app cannot upload, send, edit the master or log an application.
