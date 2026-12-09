# Automated Internship Offer Letter Setup Guide (SUJJU HR AUTOMATION)

This guide connects your existing Google Workspace setup directly to the SUJJU Software Solutions backend API and live verification portal (`https://sujjusoftwaresolutions.com/verify-certificate`) **without modifying your existing sheet layout or 2-page offer template**.

---

## 1. Existing Google Workspace Structure (Preserved As-Is)

- **Main Folder:** `SUJJU HR AUTOMATION`
  - `01_STUDENT_DATABASE` → **`SUJJU – Internship Offer Letter Management System`** (Google Sheet, tab **`Internships`**, 23 columns `A`–`W`)
  - `02_OFFER_LETTER_TEMPLATE` → **`SUJJU – MASTER INTERNSHIP OFFER LETTER TEMPLATE`** (Google Docs, 2 pages)
  - `03_GENERATED_OFFER_LETTERS` → Output folder for generated Google Docs & PDFs
  - `04_VERIFICATION_RECORDS` → Optional archive/exports folder

---

## 2. Exact 23 Column Headings (`Internships` Tab, A–W)

| Col | Exact Heading | Filled By | Docs Placeholder / Backend Mapping |
| :---: | :--- | :--- | :--- |
| A | `Intern Name` | Input (Required) | `{{INTERN_NAME}}` → `candidateName` |
| B | `First Name` | Input (Auto-derived if blank) | `{{FIRST_NAME}}` |
| C | `College / Institution` | Input | `{{INSTITUTION}}` → `collegeName` |
| D | `Roll / Registration No.` | Input | `{{ROLL_NUMBER}}` → `rollNumber` |
| E | `Email ID` | Input (Required) | `{{EMAIL}}` → `candidateEmail` |
| F | `Phone Number` | Input | `{{PHONE}}` *(Doc only, never exposed publicly)* |
| G | `Domain` | Input | `{{DOMAIN}}` → `domain` |
| H | `Role` | Input (Required) | `{{ROLE}}` → `internshipRole` |
| I | `Project` | Input | `{{PROJECT}}` |
| J | `Joining Date` | Input (Required) | `{{JOINING_DATE}}` → `startDate` |
| K | `End Date` | Input | `{{END_DATE}}` → `endDate` |
| L | `Duration` | Input | `{{DURATION}}` → `duration` |
| M | `Mode` | Input | `{{MODE}}` → `mode` (`Remote` / `On-site` / `Hybrid`) |
| N | `Stipend` | Input | `{{STIPEND}}` → `stipend` |
| O | `Mentor` | Input | `{{MENTOR}}` |
| P | `Internship Purpose` | Input | `{{PURPOSE}}` |
| Q | `Roles & Responsibilities` | Input | `{{RESPONSIBILITIES}}` |
| R | `Offer ID` | Auto-filled (or custom) | `{{OFFER_ID}}` → `offerId` (`SSS-OFR-YYYY-XXXX`) |
| S | `Issue Date` | Auto-filled (today if blank) | `{{ISSUE_DATE}}` → `issuedDate` |
| T | `Status` | Preserved (`active` / `pending` / `revoked`) | `status` *(pending is never overwritten with active)* |
| U | `QR Token Hash` | Auto-filled (SHA-256) | Matches MongoDB `verificationTokenHash` |
| V | `PDF URL` | Auto-filled | `source.pdfUrl` |
| W | `Google Doc URL` | Auto-filled | Drive link to generated Doc (`source.googleDocId`) |

---

## 3. Supported Google Docs Placeholders (All 20 Mapped)

`{{OFFER_ID}}`, `{{ISSUE_DATE}}`, `{{INTERN_NAME}}`, `{{FIRST_NAME}}`, `{{INSTITUTION}}`, `{{ROLL_NUMBER}}`, `{{EMAIL}}`, `{{PHONE}}`, `{{DOMAIN}}`, `{{ROLE}}`, `{{PROJECT}}`, `{{JOINING_DATE}}`, `{{END_DATE}}`, `{{DURATION}}`, `{{MODE}}`, `{{STIPEND}}`, `{{MENTOR}}`, `{{PURPOSE}}`, `{{RESPONSIBILITIES}}`, and `{{QR_CODE}}` (inside the Page 1 Verification Portal table cell, replaced by a crisp 96×96 px QR code image).

---

## 4. Backend Requirements & Environment Variables (When Ready to Go Live)

### Backend Dependency (Self-Hosted QR Generation)
QR code PNG images are generated **directly on the SUJJU backend** via `POST /api/offers/qr` using the `qrcode` npm package (zero third-party QR providers).
- Make sure your backend deployment runs `npm install` (so `qrcode` in `backend/package.json` is installed).
- The raw `verificationToken` is sent only inside an authenticated HTTPS `POST` JSON body (`X-Webhook-Secret` header), validated against MongoDB's SHA-256 `verificationTokenHash`, returned as an uncached `image/png` (`Cache-Control: no-store`), and is **never logged** or exposed to third parties.

### Environment Variables
Generate a 64-character random hex secret:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Configure in Render Dashboard → Environment (or Namecheap cPanel → Setup Node.js App):
- `OFFER_WEBHOOK_SECRET` = `<your generated 64-char secret>`
- `OFFER_VERIFY_BASE_URL` = `https://sujjusoftwaresolutions.com/verify-certificate`

---

## 5. Install & Configure Apps Script

1. Open **`SUJJU – Internship Offer Letter Management System`** → **Extensions → Apps Script**.
2. Replace `Code.gs` with the full contents of `OfferLetterAutomation.gs` and save (`Ctrl + S`).
3. Click **Project Settings (⚙️)** → **Script Properties** → **Add script property** for all 6 properties:

| Property | Value |
| :--- | :--- |
| `API_BASE_URL` | `https://sss-website.onrender.com/api` |
| `OFFER_WEBHOOK_SECRET` | *(exact same 64-char secret set on the backend)* |
| `TEMPLATE_DOC_ID` | *(ID from `SUJJU – MASTER INTERNSHIP OFFER LETTER TEMPLATE` URL)* |
| `OUTPUT_FOLDER_ID` | *(ID from `03_GENERATED_OFFER_LETTERS` Drive folder URL)* |
| `SHEET_NAME` | `Internships` |
| `AUTO_EMAIL_OFFER` | `false` *(change to `true` later if you want automatic Gmail sending)* |

4. Reload your Google Sheet (`F5`) → click **SUJJU Offers → Generate Pending Offer Letters** to authorize Google Apps Script once (Advanced → Go to project → Allow).

---

## 6. Daily Workflow

- **Generate offers:** Fill a new row (`A`–`Q`, leave `R` blank for auto Offer ID, set `T` to `pending` or `active` or blank for `active`), then click **SUJJU Offers → Generate Pending Offer Letters**.
- **Activate or revoke offers:** Either edit Column `T` (`active` / `pending` / `revoked`) and click **SUJJU Offers → Sync Status Changes**, or select any row and click **SUJJU Offers → Revoke Selected Row Offer**.
