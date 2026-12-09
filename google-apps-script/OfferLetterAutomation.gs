/**
 * SUJJU Software Solutions — Automated Internship Offer Letter Generator & Verifier
 *
 * Tailored to the existing Google Workspace setup:
 *   Google Sheet : SUJJU – Internship Offer Letter Management System
 *   Tab Name     : Internships (23 columns, A to W — preserved untouched)
 *   Google Doc   : SUJJU – MASTER INTERNSHIP OFFER LETTER TEMPLATE (20 placeholders)
 *   Output Folder: 03_GENERATED_OFFER_LETTERS
 *
 * Configure Script Properties (Project Settings -> Script Properties):
 *   API_BASE_URL         = https://sss-website.onrender.com/api
 *   OFFER_WEBHOOK_SECRET = <same 64-char secret set in Render / cPanel .env>
 *   TEMPLATE_DOC_ID      = <ID of SUJJU – MASTER INTERNSHIP OFFER LETTER TEMPLATE>
 *   OUTPUT_FOLDER_ID     = <ID of 03_GENERATED_OFFER_LETTERS folder>
 *   SHEET_NAME           = Internships
 *   AUTO_EMAIL_OFFER     = false   (set to 'true' to auto-email PDFs to interns)
 */

// Exact 23 column headings (A to W) in the "Internships" tab
const COLS = {
  INTERN_NAME: 'Intern Name',                   // A
  FIRST_NAME: 'First Name',                     // B
  INSTITUTION: 'College / Institution',         // C
  ROLL_NUMBER: 'Roll / Registration No.',       // D
  EMAIL: 'Email ID',                            // E
  PHONE: 'Phone Number',                        // F
  DOMAIN: 'Domain',                             // G
  ROLE: 'Role',                                 // H
  PROJECT: 'Project',                           // I
  JOINING_DATE: 'Joining Date',                 // J
  END_DATE: 'End Date',                         // K
  DURATION: 'Duration',                         // L
  MODE: 'Mode',                                 // M
  STIPEND: 'Stipend',                           // N
  MENTOR: 'Mentor',                             // O
  PURPOSE: 'Internship Purpose',                // P
  RESPONSIBILITIES: 'Roles & Responsibilities', // Q
  OFFER_ID: 'Offer ID',                         // R
  ISSUE_DATE: 'Issue Date',                     // S
  STATUS: 'Status',                             // T
  QR_TOKEN_HASH: 'QR Token Hash',               // U
  PDF_URL: 'PDF URL',                           // V
  GOOGLE_DOC_URL: 'Google Doc URL',             // W
};

const ALLOWED_STATUSES = ['pending', 'active', 'revoked'];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('SUJJU Offers')
    .addItem('Generate Pending Offer Letters', 'generatePendingOfferLetters')
    .addItem('Sync Status Changes (Active / Pending / Revoked)', 'syncAllStatuses')
    .addSeparator()
    .addItem('Revoke Selected Row Offer', 'revokeSelectedRowOffer')
    .addSeparator()
    .addItem('Diagnose Webhook Secret Fingerprint', 'diagnoseWebhookConfig')
    .addToUi();
}

function getConfig_() {
  const props = PropertiesService.getScriptProperties();
  const apiBaseUrl = (props.getProperty('API_BASE_URL') || '').trim().replace(/\/+$/, '');
  const webhookSecret = (props.getProperty('OFFER_WEBHOOK_SECRET') || '').trim();
  const templateDocId = (props.getProperty('TEMPLATE_DOC_ID') || '').trim();
  const outputFolderId = (props.getProperty('OUTPUT_FOLDER_ID') || '').trim();
  const sheetName = (props.getProperty('SHEET_NAME') || 'Internships').trim() || 'Internships';
  const autoEmail = (props.getProperty('AUTO_EMAIL_OFFER') || 'false').trim().toLowerCase() === 'true';

  if (!apiBaseUrl || !webhookSecret) {
    throw new Error('Missing API_BASE_URL or OFFER_WEBHOOK_SECRET in Script Properties.');
  }
  return { apiBaseUrl, webhookSecret, templateDocId, outputFolderId, sheetName, autoEmail };
}

function getTargetSheet_(sheetName) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (sheetName) {
    const named = ss.getSheetByName(sheetName);
    if (named) return named;
  }
  return ss.getActiveSheet();
}

function getHeaderMap_(sheet) {
  const lastCol = sheet.getLastColumn();
  if (lastCol < 1) return {};
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const map = {};
  headers.forEach(function (h, idx) {
    if (h) map[String(h).trim()] = idx; // 0-based index
  });
  return map;
}

function readCell_(row, headerMap, headerName) {
  const idx = headerMap[headerName];
  if (idx === undefined) return '';
  const val = row[idx];
  return val === null || val === undefined ? '' : val;
}

function readText_(row, headerMap, headerName) {
  return String(readCell_(row, headerMap, headerName)).trim();
}

function writeCell_(sheet, rowNum, headerMap, headerName, value) {
  const idx = headerMap[headerName];
  if (idx !== undefined) {
    sheet.getRange(rowNum, idx + 1).setValue(value);
  }
}

function formatDateIso_(val) {
  if (!val) return '';
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  const str = String(val).trim();
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return str;
}

function formatDateHuman_(val) {
  if (!val) return '';
  const d = val instanceof Date ? val : new Date(val);
  if (isNaN(d.getTime())) return String(val).trim();
  return Utilities.formatDate(d, Session.getScriptTimeZone(), 'dd MMM yyyy');
}

function deriveFirstName_(explicitFirstName, fullName) {
  if (explicitFirstName && String(explicitFirstName).trim()) {
    return String(explicitFirstName).trim();
  }
  const parts = String(fullName || '').trim().split(/\s+/);
  return parts[0] || '';
}

function normalizeModeForBackend_(rawMode) {
  const m = String(rawMode || '').trim().toLowerCase();
  if (m === 'hybrid') return 'Hybrid';
  if (m === 'on-site' || m === 'onsite' || m === 'on site' || m === 'in-office' || m === 'offline') {
    return 'On-site';
  }
  return 'Remote';
}

function normalizeStatus_(rawStatus) {
  const s = String(rawStatus || '').trim().toLowerCase();
  if (ALLOWED_STATUSES.indexOf(s) !== -1) return s;
  return 'active';
}

function sha256Hex_(input) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(input), Utilities.Charset.UTF_8);
  return bytes
    .map(function (b) {
      const hex = (b < 0 ? b + 256 : b).toString(16);
      return hex.length === 1 ? '0' + hex : hex;
    })
    .join('');
}

function escapeReplacement_(val) {
  // Prevent "$" in stipends or text from being treated as regex backreferences by Google Docs replaceText
  return String(val === null || val === undefined ? '' : val).replace(/\$/g, '$$$$');
}

function apiRequest_(url, method, payload, webhookSecret) {
  const options = {
    method: method,
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: {
      'X-Webhook-Secret': webhookSecret,
    },
  };
  if (payload !== undefined && payload !== null) {
    options.payload = JSON.stringify(payload);
  }
  const response = UrlFetchApp.fetch(url, options);
  const code = response.getResponseCode();
  const text = response.getContentText();
  let json;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new Error('Invalid JSON response (' + code + '): ' + text);
  }
  if (code < 200 || code >= 300 || !json.success) {
    throw new Error('API Error (' + code + '): ' + (json.message || text));
  }
  return json;
}

/**
 * Fetches a crisp PNG QR image directly from the SUJJU backend (POST /api/offers/qr)
 * over HTTPS POST body so the raw verification token is never sent to any third-party
 * QR provider and never appears in URL query logs.
 * Replaces {{QR_CODE}} inside the Verification Portal table cell on Page 1
 * without disturbing the 2-page layout.
 */
function insertQrCodeIntoDoc_(doc, config, offerId, rawToken) {
  const qrResp = UrlFetchApp.fetch(config.apiBaseUrl + '/offers/qr', {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: {
      'X-Webhook-Secret': config.webhookSecret,
    },
    payload: JSON.stringify({
      offerId: offerId,
      verificationToken: rawToken,
    }),
  });

  if (qrResp.getResponseCode() !== 200) {
    throw new Error('Failed to generate QR code from SUJJU backend (HTTP ' + qrResp.getResponseCode() + ').');
  }
  const qrBlob = qrResp.getBlob().setName(offerId + '-qr.png');

  const containers = [doc.getBody(), doc.getHeader(), doc.getFooter()].filter(Boolean);
  for (let c = 0; c < containers.length; c++) {
    const found = containers[c].findText('\\{\\{QR_CODE\\}\\}');
    if (found) {
      const element = found.getElement();
      const parent = element.getParent();
      element.asText().replaceText('\\{\\{QR_CODE\\}\\}', '');

      let img;
      const parentType = parent.getType();
      if (parentType === DocumentApp.ElementType.PARAGRAPH) {
        img = parent.asParagraph().appendInlineImage(qrBlob);
      } else if (parentType === DocumentApp.ElementType.LIST_ITEM) {
        img = parent.asListItem().appendInlineImage(qrBlob);
      } else {
        img = doc.getBody().appendParagraph('').appendInlineImage(qrBlob);
      }
      // 96x96 px fits cleanly inside the Page 1 Verification Portal table cell
      img.setWidth(96);
      img.setHeight(96);
      return;
    }
  }

  // Fallback only if {{QR_CODE}} is absent from template
  const fallbackImg = doc.getBody().appendParagraph('').appendInlineImage(qrBlob);
  fallbackImg.setWidth(96);
  fallbackImg.setHeight(96);
}

/**
 * Copies the Master Google Docs template into 03_GENERATED_OFFER_LETTERS,
 * fills all 20 placeholders + self-hosted QR code, exports PDF, and keeps BOTH the Google Doc and PDF.
 */
function generateDocAndPdf_(config, docFields, rawToken) {
  if (!config.templateDocId || !config.outputFolderId) {
    throw new Error('Missing TEMPLATE_DOC_ID or OUTPUT_FOLDER_ID in Script Properties.');
  }

  const templateFile = DriveApp.getFileById(config.templateDocId);
  const outputFolder = DriveApp.getFolderById(config.outputFolderId);
  const safeName = (docFields.internName || 'Intern').replace(/[^\w\s-]/g, '').trim();
  const fileBaseName = docFields.offerId + '_' + safeName.replace(/\s+/g, '_');

  const copyFile = templateFile.makeCopy(fileBaseName, outputFolder);
  const doc = DocumentApp.openById(copyFile.getId());
  const body = doc.getBody();

  // All 20 exact placeholders in SUJJU – MASTER INTERNSHIP OFFER LETTER TEMPLATE
  const replacements = {
    '{{OFFER_ID}}': docFields.offerId,
    '{{ISSUE_DATE}}': formatDateHuman_(docFields.issueDate),
    '{{INTERN_NAME}}': docFields.internName,
    '{{FIRST_NAME}}': docFields.firstName,
    '{{INSTITUTION}}': docFields.institution,
    '{{ROLL_NUMBER}}': docFields.rollNumber,
    '{{EMAIL}}': docFields.email,
    '{{PHONE}}': docFields.phone,
    '{{DOMAIN}}': docFields.domain,
    '{{ROLE}}': docFields.role,
    '{{PROJECT}}': docFields.project,
    '{{JOINING_DATE}}': formatDateHuman_(docFields.joiningDate),
    '{{END_DATE}}': formatDateHuman_(docFields.endDate),
    '{{DURATION}}': docFields.duration,
    '{{MODE}}': docFields.modeDisplay,
    '{{STIPEND}}': docFields.stipend,
    '{{MENTOR}}': docFields.mentor,
    '{{PURPOSE}}': docFields.purpose,
    '{{RESPONSIBILITIES}}': docFields.responsibilities,
  };

  const sections = [body, doc.getHeader(), doc.getFooter()].filter(Boolean);
  Object.keys(replacements).forEach(function (placeholder) {
    const escapedKey = placeholder.replace(/[{}]/g, '\\$&');
    const safeVal = escapeReplacement_(replacements[placeholder]);
    sections.forEach(function (section) {
      section.replaceText(escapedKey, safeVal);
    });
  });

  insertQrCodeIntoDoc_(doc, config, docFields.offerId, rawToken);
  doc.saveAndClose();

  const pdfBlob = copyFile.getAs('application/pdf').setName(fileBaseName + '.pdf');
  const pdfFile = outputFolder.createFile(pdfBlob);

  return {
    googleDocId: copyFile.getId(),
    googleDocUrl: copyFile.getUrl(),
    pdfFileId: pdfFile.getId(),
    pdfUrl: pdfFile.getUrl(),
    pdfBlob: pdfBlob,
  };
}

/**
 * Generates offer letters for all eligible rows in "Internships" that do not yet have a PDF URL or QR Token Hash.
 * Preserves "pending" status instead of overwriting it with "active".
 */
function generatePendingOfferLetters() {
  const config = getConfig_();
  const sheet = getTargetSheet_(config.sheetName);
  const ssId = SpreadsheetApp.getActiveSpreadsheet().getId();
  const h = getHeaderMap_(sheet);
  const lastRow = sheet.getLastRow();

  if (lastRow < 2) {
    SpreadsheetApp.getUi().alert('No intern rows found in "' + sheet.getName() + '".');
    return;
  }

  // Verify core required column headings exist in Row 1
  const requiredHeaders = [COLS.INTERN_NAME, COLS.EMAIL, COLS.ROLE, COLS.JOINING_DATE, COLS.OFFER_ID, COLS.STATUS];
  const missingHeaders = requiredHeaders.filter(function (hdr) {
    return h[hdr] === undefined;
  });
  if (missingHeaders.length > 0) {
    SpreadsheetApp.getUi().alert(
      'Missing expected column header(s) in "' + sheet.getName() + '":\n' + missingHeaders.join(', ')
    );
    return;
  }

  const values = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
  let processed = 0;
  let skipped = 0;
  const errors = [];

  for (let i = 0; i < values.length; i++) {
    const rowNum = i + 2;
    const row = values[i];

    const internName = readText_(row, h, COLS.INTERN_NAME);
    const email = readText_(row, h, COLS.EMAIL);
    const role = readText_(row, h, COLS.ROLE);
    const joiningDateRaw = readCell_(row, h, COLS.JOINING_DATE);
    const joiningDateIso = formatDateIso_(joiningDateRaw);

    const existingPdfUrl = readText_(row, h, COLS.PDF_URL);
    const existingTokenHash = readText_(row, h, COLS.QR_TOKEN_HASH);
    const rawStatusCell = readText_(row, h, COLS.STATUS);

    if (!internName || !email || !role || !joiningDateIso) {
      continue; // Incomplete row
    }
    if (existingPdfUrl || existingTokenHash) {
      skipped++;
      continue; // Already generated & registered
    }
    if (rawStatusCell.toLowerCase() === 'revoked') {
      skipped++;
      continue; // Never generate an offer for an already-revoked row
    }

    try {
      const existingOfferId = readText_(row, h, COLS.OFFER_ID);

      // Guard against duplicate Offer IDs within the sheet
      if (existingOfferId) {
        const duplicateInSheet = values.some(function (otherRow, otherIdx) {
          if (otherIdx === i) return false;
          const otherId = readText_(otherRow, h, COLS.OFFER_ID).toUpperCase();
          return otherId && otherId === existingOfferId.toUpperCase();
        });
        if (duplicateInSheet) {
          throw new Error('Duplicate Offer ID found in sheet: ' + existingOfferId);
        }
      }

      const firstName = deriveFirstName_(readText_(row, h, COLS.FIRST_NAME), internName);
      const institution = readText_(row, h, COLS.INSTITUTION);
      const rollNumber = readText_(row, h, COLS.ROLL_NUMBER);
      const phone = readText_(row, h, COLS.PHONE);
      const domain = readText_(row, h, COLS.DOMAIN) || 'Software Development';
      const project = readText_(row, h, COLS.PROJECT);
      const endDateRaw = readCell_(row, h, COLS.END_DATE);
      const endDateIso = formatDateIso_(endDateRaw);
      const duration = readText_(row, h, COLS.DURATION);
      const modeDisplay = readText_(row, h, COLS.MODE) || 'Remote';
      const stipend = readText_(row, h, COLS.STIPEND) || 'Unpaid';
      const mentor = readText_(row, h, COLS.MENTOR);
      const purpose = readText_(row, h, COLS.PURPOSE);
      const responsibilities = readText_(row, h, COLS.RESPONSIBILITIES);

      const issueDateRaw = readCell_(row, h, COLS.ISSUE_DATE);
      const issueDateObj = issueDateRaw ? new Date(issueDateRaw) : new Date();
      const issueDateIso = formatDateIso_(issueDateObj);

      // Preserve explicit "pending" status instead of overwriting it with "active"
      const requestedStatus = rawStatusCell ? normalizeStatus_(rawStatusCell) : 'active';

      const backendPayload = {
        offerId: existingOfferId || undefined,
        candidateName: internName,
        candidateEmail: email,
        collegeName: institution,
        rollNumber: rollNumber,
        internshipRole: role,
        domain: domain,
        duration: duration,
        mode: normalizeModeForBackend_(modeDisplay),
        stipend: stipend,
        startDate: joiningDateIso,
        endDate: endDateIso || null,
        issuedDate: issueDateIso,
        status: requestedStatus,
        source: {
          sheetId: ssId,
          sheetRowNumber: rowNum,
        },
      };

      // 1) Mint Offer ID + Cryptographic QR Token on SUJJU Backend
      const syncResult = apiRequest_(
        config.apiBaseUrl + '/offers/sync',
        'post',
        backendPayload,
        config.webhookSecret
      );
      const offerId = syncResult.offerId;
      const verifyUrl = syncResult.verifyUrl;
      const rawToken = syncResult.verificationToken;
      const persistedStatus = (syncResult.offer && syncResult.offer.status) || requestedStatus;

      if (!verifyUrl || !rawToken) {
        throw new Error(
          'Backend did not return a fresh verification token (Offer ID ' +
            offerId +
            ' may already exist in MongoDB).'
        );
      }

      const tokenHash = sha256Hex_(rawToken);

      // 2) Fill Master Google Docs Template + Embed Self-Hosted QR Code + Export PDF into 03_GENERATED_OFFER_LETTERS
      const docResult = generateDocAndPdf_(
        config,
        {
          offerId: offerId,
          issueDate: issueDateObj,
          internName: internName,
          firstName: firstName,
          institution: institution,
          rollNumber: rollNumber,
          email: email,
          phone: phone,
          domain: domain,
          role: role,
          project: project,
          joiningDate: joiningDateRaw,
          endDate: endDateRaw,
          duration: duration,
          modeDisplay: modeDisplay,
          stipend: stipend,
          mentor: mentor,
          purpose: purpose,
          responsibilities: responsibilities,
        },
        rawToken
      );

      // 3) Sync generated PDF URL & Google Doc ID back to SUJJU Backend (keeps same QR token)
      apiRequest_(
        config.apiBaseUrl + '/offers/sync',
        'post',
        Object.assign({}, backendPayload, {
          offerId: offerId,
          status: persistedStatus,
          source: {
            sheetId: ssId,
            sheetRowNumber: rowNum,
            googleDocId: docResult.googleDocId,
            pdfUrl: docResult.pdfUrl,
          },
        }),
        config.webhookSecret
      );

      // 4) Write outputs back to their exact existing columns (preserving all formatting)
      writeCell_(sheet, rowNum, h, COLS.OFFER_ID, offerId);
      if (!issueDateRaw) {
        writeCell_(sheet, rowNum, h, COLS.ISSUE_DATE, issueDateObj);
      }
      if (!readText_(row, h, COLS.FIRST_NAME) && firstName) {
        writeCell_(sheet, rowNum, h, COLS.FIRST_NAME, firstName);
      }
      // Preserve pending/active status accurately — never force pending -> active
      writeCell_(sheet, rowNum, h, COLS.STATUS, persistedStatus);
      writeCell_(sheet, rowNum, h, COLS.QR_TOKEN_HASH, tokenHash);
      writeCell_(sheet, rowNum, h, COLS.PDF_URL, docResult.pdfUrl);
      writeCell_(sheet, rowNum, h, COLS.GOOGLE_DOC_URL, docResult.googleDocUrl);

      // 5) Optional: Auto-email PDF Offer Letter (only when AUTO_EMAIL_OFFER = 'true' and status is active)
      // Raw verification token stays strictly inside the attached PDF QR code, not in plain email text
      if (config.autoEmail && persistedStatus === 'active' && docResult.pdfBlob) {
        MailApp.sendEmail({
          to: email,
          subject: 'Internship Offer Letter (' + offerId + ') — SUJJU Software Solutions',
          body:
            'Dear ' +
            firstName +
            ',\n\nCongratulations! Please find attached your official Internship Offer Letter for the role of ' +
            role +
            ' (' +
            domain +
            ') at SUJJU Software Solutions.\n\nOffer ID: ' +
            offerId +
            '\nVerification Portal: https://sujjusoftwaresolutions.com/verify-certificate\n(Scan the QR code printed on Page 1 of your offer letter to verify instantly.)\n\nBest regards,\nSUJJU Software Solutions',
          attachments: [docResult.pdfBlob],
        });
      }

      processed++;
    } catch (err) {
      errors.push('Row ' + rowNum + ': ' + err.message);
    }
  }

  const summary =
    'Processed ' +
    processed +
    ' offer letter(s).' +
    (skipped ? '\nSkipped ' + skipped + ' already-generated/revoked row(s).' : '') +
    (errors.length ? '\n\nErrors:\n' + errors.join('\n') : '');
  SpreadsheetApp.getUi().alert(summary);
}

/**
 * Syncs Status (active / pending / revoked) from Column T to the SUJJU Backend
 * for all rows in "Internships" that have an Offer ID in Column R.
 */
function syncAllStatuses() {
  const config = getConfig_();
  const sheet = getTargetSheet_(config.sheetName);
  const h = getHeaderMap_(sheet);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  const values = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
  let updated = 0;
  const errors = [];

  for (let i = 0; i < values.length; i++) {
    const rowNum = i + 2;
    const row = values[i];
    const offerId = readText_(row, h, COLS.OFFER_ID);
    const status = readText_(row, h, COLS.STATUS).toLowerCase();

    if (!offerId || ALLOWED_STATUSES.indexOf(status) === -1) continue;

    try {
      apiRequest_(
        config.apiBaseUrl + '/offers/' + encodeURIComponent(offerId) + '/status',
        'patch',
        { status: status },
        config.webhookSecret
      );
      updated++;
    } catch (err) {
      errors.push('Row ' + rowNum + ' (' + offerId + '): ' + err.message);
    }
  }

  SpreadsheetApp.getUi().alert(
    'Synced status for ' + updated + ' offer(s).' + (errors.length ? '\n\nErrors:\n' + errors.join('\n') : '')
  );
}

/**
 * Immediately revokes the offer in the currently selected row on the SUJJU backend
 * and updates Column T ("Status") to "revoked".
 */
function revokeSelectedRowOffer() {
  const config = getConfig_();
  const sheet = getTargetSheet_(config.sheetName);
  const ui = SpreadsheetApp.getUi();
  const rowNum = sheet.getActiveCell().getRow();

  if (rowNum < 2) {
    ui.alert('Please select an intern row (row 2 or below).');
    return;
  }

  const h = getHeaderMap_(sheet);
  const offerIdIdx = h[COLS.OFFER_ID];
  if (offerIdIdx === undefined) {
    ui.alert('Could not find the "' + COLS.OFFER_ID + '" column.');
    return;
  }

  const offerId = String(sheet.getRange(rowNum, offerIdIdx + 1).getValue() || '').trim();
  if (!offerId) {
    ui.alert('Selected row does not have an Offer ID yet.');
    return;
  }

  const prompt = ui.prompt('Revoke Offer ' + offerId, 'Optional reason for revocation:', ui.ButtonSet.OK_CANCEL);
  if (prompt.getSelectedButton() !== ui.Button.OK) return;

  const reason = prompt.getResponseText().trim();
  apiRequest_(
    config.apiBaseUrl + '/offers/' + encodeURIComponent(offerId) + '/status',
    'patch',
    { status: 'revoked', revokedReason: reason },
    config.webhookSecret
  );

  writeCell_(sheet, rowNum, h, COLS.STATUS, 'revoked');
  ui.alert('Offer ' + offerId + ' has been revoked in the live SUJJU verification registry.');
}

/**
 * Safe administrator-only diagnostic: displays ONLY secret length, trimmed length,
 * whitespace/quote detection, and a short SHA-256 fingerprint (first 12 hex chars).
 * Never displays or logs the actual secret value.
 */
function diagnoseWebhookConfig() {
  const props = PropertiesService.getScriptProperties();
  const rawSecret = props.getProperty('OFFER_WEBHOOK_SECRET');
  const apiBaseUrl = (props.getProperty('API_BASE_URL') || '').trim();
  const sheetName = (props.getProperty('SHEET_NAME') || 'Internships').trim();

  const isSet = rawSecret !== null && rawSecret !== undefined && String(rawSecret).length > 0;
  const rawStr = isSet ? String(rawSecret) : '';
  const trimmedStr = rawStr.trim();
  const hasEdgeWhitespace = rawStr !== trimmedStr;
  const hasNewlines = /[\r\n]/.test(rawStr);
  const hasQuotes = /^["']|["']$/.test(trimmedStr);
  const shortFingerprint = trimmedStr ? sha256Hex_(trimmedStr).slice(0, 12) : '(empty)';

  const lines = [
    'SUJJU Webhook Configuration Diagnostic (Secret Never Shown)',
    '----------------------------------------------------------',
    'API_BASE_URL: ' + (apiBaseUrl || '(not set)'),
    'SHEET_NAME: ' + sheetName,
    'OFFER_WEBHOOK_SECRET present: ' + (isSet ? 'Yes' : 'No'),
    'Raw length: ' + rawStr.length,
    'Trimmed length: ' + trimmedStr.length,
    'Leading/trailing whitespace: ' + (hasEdgeWhitespace ? 'YES (trim recommended)' : 'No'),
    'Contains newline characters: ' + (hasNewlines ? 'YES (remove line breaks)' : 'No'),
    'Wrapped in quotes: ' + (hasQuotes ? 'YES (remove quotes)' : 'No'),
    'SHA-256 fingerprint (12 hex): ' + shortFingerprint,
  ];

  SpreadsheetApp.getUi().alert(lines.join('\n'));
}
