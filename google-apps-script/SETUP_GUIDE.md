# Automated Internship Offer Letter Setup Guide (Google Sheets + Google Docs + QR Verification)

This guide connects your **Google Sheet** and **Google Docs Offer Letter Template** directly to the SUJJU Software Solutions backend API and live verification page.

---

## 1. Backend Environment Variables (Render / Namecheap cPanel)

Generate a 64-character random hex secret locally:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Add these variables to your backend environment (Render Dashboard -> Environment, or cPanel -> Setup Node.js App):

| Variable | Value |
| :--- | :--- |
| `OFFER_WEBHOOK_SECRET` | Your generated 64-char secret |
| `OFFER_VERIFY_BASE_URL` | `https://sujjusoftwaresolutions.com/verify-certificate` *(or your live Netlify domain)* |

---

## 2. Google Sheet Columns (Row 1 Headers)

Create a Google Sheet with a tab named `Offers` and the exact Row 1 headers below:

| Column | Header | Required | Notes |
| :--- | :--- | :--- | :--- |
| A | `Offer ID` | Auto-filled | Leave blank for auto `SSS-OFR-2026-0001` |
| B | `Candidate Name` | Yes | Student full name |
| C | `Candidate Email` | Yes | Student email |
| D | `College Name` | Optional | College / Institution |
| E | `Roll Number` | Optional | University Roll No |
| F | `Internship Role` | Yes | e.g., `Full Stack Web Development Intern` |
| G | `Domain` | Optional | e.g., `Web Development`, `AI & ML`, `Data Science` |
| H | `Department` | Optional | e.g., `Engineering` |
| I | `Duration` | Optional | e.g., `8 Weeks` |
| J | `Mode` | Optional | `Remote`, `On-site`, or `Hybrid` |
| K | `Stipend` | Optional | e.g., `Unpaid` or `₹5,000/month` |
| L | `Start Date` | Yes | Date (YYYY-MM-DD) |
| M | `End Date` | Optional | Date (YYYY-MM-DD) |
| N | `Issued Date` | Auto-filled | Defaults to today |
| O | `Status` | Auto-filled | `pending`, `active`, or `revoked` |
| P | `Revoked Reason` | Optional | Shown publicly if revoked |
| Q | `Verify URL` | Auto-filled | Official QR link (`https://sujjusoftwaresolutions.com/verify-certificate?...`) |
| R | `PDF Link` | Auto-filled | Generated PDF Drive link |
| S | `Synced At` | Auto-filled | Last backend sync timestamp |

---

## 3. Google Docs Offer Letter Template Placeholders

Design your official SUJJU Software Solutions offer letter in Google Docs and insert these placeholders wherever needed:

- `{{OFFER_ID}}`
- `{{CANDIDATE_NAME}}`
- `{{CANDIDATE_EMAIL}}`
- `{{COLLEGE_NAME}}`
- `{{ROLL_NUMBER}}`
- `{{INTERNSHIP_ROLE}}`
- `{{DOMAIN}}`
- `{{DEPARTMENT}}`
- `{{DURATION}}`
- `{{MODE}}`
- `{{STIPEND}}`
- `{{START_DATE}}`
- `{{END_DATE}}`
- `{{ISSUED_DATE}}`
- `{{VERIFY_URL}}`
- `{{QR_CODE}}` *(automatically replaced by a scannable 110×110px QR code image)*

Copy the **Document ID** from the Google Docs URL (`https://docs.google.com/document/d/<TEMPLATE_DOC_ID>/edit`) and create a Drive folder for PDFs (`https://drive.google.com/drive/folders/<OUTPUT_FOLDER_ID>`).

---

## 4. Install the Apps Script

1. Open your Google Sheet → **Extensions → Apps Script**.
2. Replace `Code.gs` with the full contents of `OfferLetterAutomation.gs`.
3. Go to **Project Settings (gear icon) → Script Properties** and add:
   - `API_BASE_URL` = `https://sss-website.onrender.com/api`
   - `OFFER_WEBHOOK_SECRET` = *(exact same secret from Step 1)*
   - `TEMPLATE_DOC_ID` = *(your Google Docs template ID)*
   - `OUTPUT_FOLDER_ID` = *(your Google Drive folder ID)*
   - `SHEET_NAME` = `Offers`
   - `AUTO_EMAIL_OFFER` = `false` *(set to `true` to auto-email PDFs to students)*
4. Reload your Google Sheet — a new **SUJJU Offers** menu appears in the toolbar:
   - **Generate Pending Offer Letters**: Mints unique Offer ID + cryptographic QR token, generates PDF with embedded QR code, saves PDF in Drive, and writes links back to the Sheet.
   - **Sync Status Changes (Active / Revoked)**: Pushes status edits from the Sheet to MongoDB.
   - **Revoke Selected Row Offer**: Instantly revokes the highlighted offer on the live website.
