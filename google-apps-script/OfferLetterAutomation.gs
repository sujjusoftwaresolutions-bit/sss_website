/**
 * SUJJU Software Solutions — Automated Internship Offer Letter Generator & Verifier
 *
 * Connects Google Sheets + Google Docs Template + QR Code + SUJJU Backend API.
 *
 * Configure Script Properties (Project Settings -> Script Properties):
 *   API_BASE_URL         = https://sss-website.onrender.com/api
 *   OFFER_WEBHOOK_SECRET = <same 64-char secret set in Render / cPanel .env>
 *   TEMPLATE_DOC_ID      = <Google Docs Offer Letter Template ID>
 *   OUTPUT_FOLDER_ID     = <Google Drive Folder ID for generated PDFs>
 *   SHEET_NAME           = Offers          (optional, defaults to active sheet)
 *   AUTO_EMAIL_OFFER     = false           (optional: 'true' to auto-email PDFs via Gmail)
 */

const COLS = {
  OFFER_ID: 'Offer ID',
  CANDIDATE_NAME: 'Candidate Name',
  CANDIDATE_EMAIL: 'Candidate Email',
  COLLEGE_NAME: 'College Name',
  ROLL_NUMBER: 'Roll Number',
  INTERNSHIP_ROLE: 'Internship Role',
  DOMAIN: 'Domain',
  DEPARTMENT: 'Department',
  DURATION: 'Duration',
  MODE: 'Mode',
  STIPEND: 'Stipend',
  START_DATE: 'Start Date',
  END_DATE: 'End Date',
  ISSUED_DATE: 'Issued Date',
  STATUS: 'Status',
  REVOKED_REASON: 'Revoked Reason',
  VERIFY_URL: 'Verify URL',
  PDF_LINK: 'PDF Link',
  SYNCED_AT: 'Synced At',
};

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('SUJJU Offers')
    .addItem('Generate Pending Offer Letters', 'generatePendingOfferLetters')
    .addItem('Sync Status Changes (Active / Revoked)', 'syncAllStatuses')
    .addSeparator()
    .addItem('Revoke Selected Row Offer', 'revokeSelectedRowOffer')
    .addToUi();
}

function getConfig_() {
  const props = PropertiesService.getScriptProperties();
  const apiBaseUrl = (props.getProperty('API_BASE_URL') || '').replace(/\/+$/, '');
  const webhookSecret = props.getProperty('OFFER_WEBHOOK_SECRET') || '';
  const templateDocId = props.getProperty('TEMPLATE_DOC_ID') || '';
  const outputFolderId = props.getProperty('OUTPUT_FOLDER_ID') || '';
  const sheetName = props.getProperty('SHEET_NAME') || '';
  const autoEmail = (props.getProperty('AUTO_EMAIL_OFFER') || 'false').toLowerCase() === 'true';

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
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const map = {};
  headers.forEach(function (h, idx) {
    if (h) map[String(h).trim()] = idx; // 0-based
  });
  return map;
}

function formatDateIso_(val) {
  if (!val) return '';
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(val).trim();
}

function formatDateHuman_(val) {
  if (!val) return '';
  const d = val instanceof Date ? val : new Date(val);
  if (isNaN(d.getTime())) return String(val);
  return Utilities.formatDate(d, Session.getScriptTimeZone(), 'dd MMM yyyy');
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

function insertQrCodeIntoDoc_(body, verifyUrl) {
  const qrEndpoint =
    'https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=6&data=' +
    encodeURIComponent(verifyUrl);
  const qrBlob = UrlFetchApp.fetch(qrEndpoint).getBlob().setName('offer-qr.png');

  const found = body.findText('\\{\\{QR_CODE\\}\\}');
  if (found) {
    const element = found.getElement();
    const parent = element.getParent();
    element.asText().replaceText('\\{\\{QR_CODE\\}\\}', '');
    const img = parent.asParagraph().appendInlineImage(qrBlob);
    img.setWidth(110);
    img.setHeight(110);
  } else {
    const p = body.appendParagraph('Scan to verify authenticity:');
    const img = p.appendInlineImage(qrBlob);
    img.setWidth(110);
    img.setHeight(110);
  }
}

function generateDocAndPdf_(config, offerData, verifyUrl) {
  if (!config.templateDocId || !config.outputFolderId) {
    return { googleDocId: '', pdfUrl: '' };
  }

  const templateFile = DriveApp.getFileById(config.templateDocId);
  const outputFolder = DriveApp.getFolderById(config.outputFolderId);
  const safeName = (offerData.candidateName || 'Candidate').replace(/[^\w\s-]/g, '').trim();
  const fileBaseName = offerData.offerId + '_' + safeName.replace(/\s+/g, '_');

  const copyFile = templateFile.makeCopy(fileBaseName, outputFolder);
  const doc = DocumentApp.openById(copyFile.getId());
  const body = doc.getBody();

  const replacements = {
    '{{OFFER_ID}}': offerData.offerId,
    '{{CANDIDATE_NAME}}': offerData.candidateName,
    '{{CANDIDATE_EMAIL}}': offerData.candidateEmail,
    '{{COLLEGE_NAME}}': offerData.collegeName || '',
    '{{ROLL_NUMBER}}': offerData.rollNumber || '',
    '{{INTERNSHIP_ROLE}}': offerData.internshipRole,
    '{{DOMAIN}}': offerData.domain || 'Software Development',
    '{{DEPARTMENT}}': offerData.department || '',
    '{{DURATION}}': offerData.duration || '',
    '{{MODE}}': offerData.mode || 'Remote',
    '{{STIPEND}}': offerData.stipend || 'Unpaid',
    '{{START_DATE}}': formatDateHuman_(offerData.startDate),
    '{{END_DATE}}': formatDateHuman_(offerData.endDate),
    '{{ISSUED_DATE}}': formatDateHuman_(offerData.issuedDate || new Date()),
    '{{VERIFY_URL}}': verifyUrl,
  };

  Object.keys(replacements).forEach(function (placeholder) {
    const escaped = placeholder.replace(/[{}]/g, '\\$&');
    body.replaceText(escaped, replacements[placeholder]);
  });

  insertQrCodeIntoDoc_(body, verifyUrl);
  doc.saveAndClose();

  const pdfBlob = copyFile.getAs('application/pdf').setName(fileBaseName + '.pdf');
  const pdfFile = outputFolder.createFile(pdfBlob);

  // Clean up editable working copy (keep PDF in Drive)
  copyFile.setTrashed(true);

  return {
    googleDocId: pdfFile.getId(),
    pdfUrl: pdfFile.getUrl(),
    pdfBlob: pdfBlob,
  };
}

/**
 * Generates offer letters for all rows missing a PDF Link (or Verify URL).
 */
function generatePendingOfferLetters() {
  const config = getConfig_();
  const sheet = getTargetSheet_(config.sheetName);
  const ssId = SpreadsheetApp.getActiveSpreadsheet().getId();
  const h = getHeaderMap_(sheet);
  const lastRow = sheet.getLastRow();

  if (lastRow < 2) {
    SpreadsheetApp.getUi().alert('No candidate rows found.');
    return;
  }

  const values = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
  let processed = 0;
  const errors = [];

  for (let i = 0; i < values.length; i++) {
    const rowNum = i + 2;
    const row = values[i];

    const candidateName = h[COLS.CANDIDATE_NAME] !== undefined ? String(row[h[COLS.CANDIDATE_NAME]] || '').trim() : '';
    const candidateEmail = h[COLS.CANDIDATE_EMAIL] !== undefined ? String(row[h[COLS.CANDIDATE_EMAIL]] || '').trim() : '';
    const internshipRole = h[COLS.INTERNSHIP_ROLE] !== undefined ? String(row[h[COLS.INTERNSHIP_ROLE]] || '').trim() : '';
    const startDate = h[COLS.START_DATE] !== undefined ? formatDateIso_(row[h[COLS.START_DATE]]) : '';
    const existingVerifyUrl = h[COLS.VERIFY_URL] !== undefined ? String(row[h[COLS.VERIFY_URL]] || '').trim() : '';

    if (!candidateName || !candidateEmail || !internshipRole || !startDate) {
      continue; // Incomplete row
    }
    if (existingVerifyUrl) {
      continue; // Already generated
    }

    try {
      const existingOfferId = h[COLS.OFFER_ID] !== undefined ? String(row[h[COLS.OFFER_ID]] || '').trim() : '';
      const issuedDate = h[COLS.ISSUED_DATE] !== undefined ? formatDateIso_(row[h[COLS.ISSUED_DATE]]) : formatDateIso_(new Date());

      // Guard against duplicate Offer IDs within the sheet itself
      if (existingOfferId) {
        const duplicateInSheet = values.some(function (otherRow, otherIdx) {
          if (otherIdx === i) return false;
          const otherId = h[COLS.OFFER_ID] !== undefined ? String(otherRow[h[COLS.OFFER_ID]] || '').trim().toUpperCase() : '';
          return otherId && otherId === existingOfferId.toUpperCase();
        });
        if (duplicateInSheet) {
          throw new Error('Duplicate Offer ID in sheet: ' + existingOfferId);
        }
      }

      const payload = {
        offerId: existingOfferId || undefined,
        candidateName: candidateName,
        candidateEmail: candidateEmail,
        collegeName: h[COLS.COLLEGE_NAME] !== undefined ? String(row[h[COLS.COLLEGE_NAME]] || '').trim() : '',
        rollNumber: h[COLS.ROLL_NUMBER] !== undefined ? String(row[h[COLS.ROLL_NUMBER]] || '').trim() : '',
        internshipRole: internshipRole,
        domain: h[COLS.DOMAIN] !== undefined ? String(row[h[COLS.DOMAIN]] || 'Software Development').trim() : 'Software Development',
        department: h[COLS.DEPARTMENT] !== undefined ? String(row[h[COLS.DEPARTMENT]] || '').trim() : '',
        duration: h[COLS.DURATION] !== undefined ? String(row[h[COLS.DURATION]] || '').trim() : '',
        mode: h[COLS.MODE] !== undefined ? String(row[h[COLS.MODE]] || 'Remote').trim() : 'Remote',
        stipend: h[COLS.STIPEND] !== undefined ? String(row[h[COLS.STIPEND]] || 'Unpaid').trim() : 'Unpaid',
        startDate: startDate,
        endDate: h[COLS.END_DATE] !== undefined ? formatDateIso_(row[h[COLS.END_DATE]]) : null,
        issuedDate: issuedDate || formatDateIso_(new Date()),
        status: h[COLS.STATUS] !== undefined ? String(row[h[COLS.STATUS]] || 'active').trim().toLowerCase() : 'active',
        source: {
          sheetId: ssId,
          sheetRowNumber: rowNum,
        },
      };

      // 1) Mint Offer ID + Cryptographic QR Token on SUJJU Backend
      const syncResult = apiRequest_(config.apiBaseUrl + '/offers/sync', 'post', payload, config.webhookSecret);
      const offerId = syncResult.offerId;
      const verifyUrl = syncResult.verifyUrl;

      // 2) Generate Offer Letter PDF with embedded QR Code from Google Docs Template
      const docResult = generateDocAndPdf_(config, Object.assign({}, payload, { offerId: offerId }), verifyUrl);

      // 3) Save generated PDF traceability back to backend if PDF was created
      if (docResult.pdfUrl) {
        apiRequest_(
          config.apiBaseUrl + '/offers/sync',
          'post',
          Object.assign({}, payload, {
            offerId: offerId,
            source: {
              sheetId: ssId,
              sheetRowNumber: rowNum,
              googleDocId: docResult.googleDocId,
              pdfUrl: docResult.pdfUrl,
            },
          }),
          config.webhookSecret
        );
      }

      // 4) Write Offer ID, Status, Verify URL, PDF Link, Synced At back to Sheet
      if (h[COLS.OFFER_ID] !== undefined) sheet.getRange(rowNum, h[COLS.OFFER_ID] + 1).setValue(offerId);
      if (h[COLS.STATUS] !== undefined) sheet.getRange(rowNum, h[COLS.STATUS] + 1).setValue('active');
      if (h[COLS.ISSUED_DATE] !== undefined && !row[h[COLS.ISSUED_DATE]]) {
        sheet.getRange(rowNum, h[COLS.ISSUED_DATE] + 1).setValue(new Date());
      }
      if (h[COLS.VERIFY_URL] !== undefined) sheet.getRange(rowNum, h[COLS.VERIFY_URL] + 1).setValue(verifyUrl);
      if (h[COLS.PDF_LINK] !== undefined && docResult.pdfUrl) {
        sheet.getRange(rowNum, h[COLS.PDF_LINK] + 1).setValue(docResult.pdfUrl);
      }
      if (h[COLS.SYNCED_AT] !== undefined) {
        sheet.getRange(rowNum, h[COLS.SYNCED_AT] + 1).setValue(new Date());
      }

      // 5) Optional: Auto-email PDF Offer Letter to Candidate
      if (config.autoEmail && docResult.pdfBlob) {
        MailApp.sendEmail({
          to: candidateEmail,
          subject: 'Internship Offer Letter (' + offerId + ') — SUJJU Software Solutions',
          body:
            'Dear ' +
            candidateName +
            ',\n\nCongratulations! Please find attached your official Internship Offer Letter for the role of ' +
            internshipRole +
            ' at SUJJU Software Solutions.\n\nOffer ID: ' +
            offerId +
            '\nVerify online: ' +
            verifyUrl +
            '\n\nBest regards,\nSUJJU Software Solutions',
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
    (errors.length ? '\n\nErrors:\n' + errors.join('\n') : '');
  SpreadsheetApp.getUi().alert(summary);
}

/**
 * Syncs Active / Revoked status from the sheet to the SUJJU Backend for all rows with an Offer ID.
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
    const offerId = h[COLS.OFFER_ID] !== undefined ? String(row[h[COLS.OFFER_ID]] || '').trim() : '';
    const status = h[COLS.STATUS] !== undefined ? String(row[h[COLS.STATUS]] || '').trim().toLowerCase() : '';
    const reason = h[COLS.REVOKED_REASON] !== undefined ? String(row[h[COLS.REVOKED_REASON]] || '').trim() : '';

    if (!offerId || (status !== 'active' && status !== 'revoked' && status !== 'pending')) continue;

    try {
      apiRequest_(
        config.apiBaseUrl + '/offers/' + encodeURIComponent(offerId) + '/status',
        'patch',
        { status: status, revokedReason: reason },
        config.webhookSecret
      );
      if (h[COLS.SYNCED_AT] !== undefined) {
        sheet.getRange(rowNum, h[COLS.SYNCED_AT] + 1).setValue(new Date());
      }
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
 * Immediately revokes the offer in the currently active row.
 */
function revokeSelectedRowOffer() {
  const config = getConfig_();
  const sheet = getTargetSheet_(config.sheetName);
  const ui = SpreadsheetApp.getUi();
  const rowNum = sheet.getActiveCell().getRow();
  if (rowNum < 2) {
    ui.alert('Please select a candidate row (row 2 or below).');
    return;
  }

  const h = getHeaderMap_(sheet);
  const offerId = String(sheet.getRange(rowNum, h[COLS.OFFER_ID] + 1).getValue() || '').trim();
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

  if (h[COLS.STATUS] !== undefined) sheet.getRange(rowNum, h[COLS.STATUS] + 1).setValue('revoked');
  if (h[COLS.REVOKED_REASON] !== undefined) sheet.getRange(rowNum, h[COLS.REVOKED_REASON] + 1).setValue(reason);
  if (h[COLS.SYNCED_AT] !== undefined) sheet.getRange(rowNum, h[COLS.SYNCED_AT] + 1).setValue(new Date());

  ui.alert('Offer ' + offerId + ' has been revoked and updated live on the website.');
}
