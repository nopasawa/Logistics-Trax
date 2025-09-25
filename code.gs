const SHEET_ID = '1LsO5zBQI9cBEHfeQjZ7OADnbDj6sLvSKOzONzhINdUM';
const DRIVE_FOLDER_ID = '1wvHqx_izqUo5wy-RZk83C0zO1cqVKfUn'; // ID โฟลเดอร์สำหรับเก็บหลักฐาน
const SHEET_NAME = 'Shipments';

/****************************************
 * MAIN REQUEST HANDLERS
 ****************************************/

/**
 * Handles GET requests. Routes actions to appropriate functions.
 * @param {object} e The event parameter from the web app request.
 * @returns {ContentService.TextOutput} JSON response.
 */
function doGet(e) {
  try {
    const action = e.parameter.action;
    if (!action) throw new Error("GET request must include an 'action' parameter.");
    let result;
    switch (action) {
      case 'read':
        result = readAllData();
        break;
      default:
        throw new Error(`Invalid GET action: ${action}`);
    }
    return createSuccessResponse(result);
  } catch (error) {
    return createErrorResponse(error);
  }
}

/**
 * Handles POST requests. Routes actions to appropriate functions.
 * @param {object} e The event parameter from the web app request.
 * @returns {ContentService.TextOutput} JSON response.
 */
function doPost(e) {
  try {
    const action = e.parameter.action;
    if (!action) throw new Error("POST request must include an 'action' parameter.");
    const data = JSON.parse(e.postData.contents);
    let result;
    switch (action) {
      case 'create':
        result = createData(data);
        break;
      case 'update':
        result = updateData(data);
        break;
      case 'delete':
        result = deleteData(data);
        break;
      case 'init':
        result = initializeSheet();
        break;
      default:
        throw new Error(`Invalid POST action: ${action}`);
    }
    return createSuccessResponse(result);
  } catch (error) {
    return createErrorResponse(error, e.postData.contents);
  }
}

/****************************************
 * RESPONSE UTILITIES
 ****************************************/
function createSuccessResponse(data) {
  const response = { status: 'success', ...data };
  return ContentService.createTextOutput(JSON.stringify(response))
    .setMimeType(ContentService.MimeType.JSON);
}

function createErrorResponse(error, payload) {
    console.error(`Error: ${error.message}. Stack: ${error.stack}. Payload: ${payload || 'N/A'}`);
    const response = { status: 'error', message: error.message };
    return ContentService.createTextOutput(JSON.stringify(response))
        .setMimeType(ContentService.MimeType.JSON);
}

/****************************************
 * CORE SHEET LOGIC
 ****************************************/
function initializeSheet() {
  getOrCreateSheet();
  return { message: 'Sheet is initialized and ready.' };
}

function createData(data) {
  const sheet = getOrCreateSheet();
  const headers = getHeaders(sheet);
  const newId = new Date().getTime();
  const initialHistory = [{
    status: data.status,
    timestamp: newId
  }];
  const newRowData = {
    id: newId,
    tracking: data.tracking,
    customer: data.customer,
    status: data.status,
    history: JSON.stringify(initialHistory),
    details: data.details || ''
  };
  const newRow = headers.map(header => newRowData[header]);
  sheet.appendRow(newRow);
  return { data: newRowData };
}

function readAllData() {
  const sheet = getOrCreateSheet();
  if (sheet.getLastRow() < 2) return { data: [] };
  const allValues = sheet.getDataRange().getValues();
  const headers = allValues.shift().map(h => h.toLowerCase());
  const data = allValues.map(row => {
    const obj = {};
    headers.forEach((header, index) => {
      obj[header] = row[index];
    });
    return obj;
  });
  return { data };
}

function updateData(data) {
  const sheet = getOrCreateSheet();
  const headers = getHeaders(sheet);
  const idColumnIndex = headers.indexOf('id') + 1;
  const statusColumnIndex = headers.indexOf('status') + 1;
  const historyColumnIndex = headers.indexOf('history') + 1;

  if (sheet.getLastRow() < 2) throw new Error("Cannot update: sheet is empty.");

  const idColumnValues = sheet.getRange(2, idColumnIndex, sheet.getLastRow() - 1, 1).getValues().flat();
  const rowIndex = idColumnValues.findIndex(id => id.toString() === data.id.toString()) + 2;

  if (rowIndex < 2) throw new Error(`Record with ID ${data.id} not found.`);

  const historyCell = sheet.getRange(rowIndex, historyColumnIndex);
  let history = [];
  try {
    const currentHistory = historyCell.getValue();
    if (currentHistory) history = JSON.parse(currentHistory);
  } catch (e) { /* Ignore parsing errors */ }
  
  const newTimestamp = new Date().getTime();
  const newHistoryEntry = {
    status: data.status,
    timestamp: newTimestamp
  };

  // If photo and signature data exist, upload them and add URLs to history
  if (data.photo && data.signature) {
    const trackingNumber = sheet.getRange(rowIndex, headers.indexOf('tracking') + 1).getValue();
    const photoUrl = uploadFileToDrive(data.photo, `${trackingNumber}_photo_${newTimestamp}.jpg`, 'image/jpeg');
    const signatureUrl = uploadFileToDrive(data.signature, `${trackingNumber}_signature_${newTimestamp}.png`, 'image/png');
    newHistoryEntry.photoUrl = photoUrl;
    newHistoryEntry.signatureUrl = signatureUrl;
  }

  history.push(newHistoryEntry);

  sheet.getRange(rowIndex, statusColumnIndex).setValue(data.status);
  historyCell.setValue(JSON.stringify(history));

  const updatedRowValues = sheet.getRange(rowIndex, 1, 1, sheet.getLastColumn()).getValues()[0];
  const updatedObject = {};
  headers.forEach((header, index) => {
      updatedObject[header] = updatedRowValues[index];
  });
  return { data: updatedObject };
}

function deleteData(data) {
  const sheet = getOrCreateSheet();
  const headers = getHeaders(sheet);
  const idColumnIndex = headers.indexOf('id') + 1;

  if (sheet.getLastRow() < 2) throw new Error("Cannot delete: sheet is empty.");

  const idColumnValues = sheet.getRange(2, idColumnIndex, sheet.getLastRow() - 1, 1).getValues().flat();
  const rowIndex = idColumnValues.findIndex(id => id.toString() === data.id.toString()) + 2;

  if (rowIndex < 2) throw new Error(`Record with ID ${data.id} not found.`);

  sheet.deleteRow(rowIndex);
  return { message: `Record with ID ${data.id} deleted.` };
}

/****************************************
 * GOOGLE DRIVE & SHEET UTILITIES
 ****************************************/

/**
 * Uploads a base64 encoded file to a specific Google Drive folder.
 * @param {string} base64Data The base64 encoded data of the file.
 * @param {string} fileName The desired name for the file.
 * @param {string} mimeType The MIME type of the file.
 * @returns {string} The URL of the uploaded file.
 */
function uploadFileToDrive(base64Data, fileName, mimeType) {
  try {
    const decoded = Utilities.base64Decode(base64Data);
    const blob = Utilities.newBlob(decoded, mimeType, fileName);
    const folder = DriveApp.getFolderById(DRIVE_FOLDER_ID);
    const file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); // Make file public
    return file.getUrl();
  } catch (e) {
    console.error(`Failed to upload file "${fileName}" to Drive. Error: ${e.message}`);
    return null; // Return null if upload fails
  }
}

function getOrCreateSheet() {
  const spreadsheet = SpreadsheetApp.openById(SHEET_ID);
  let sheet = spreadsheet.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(SHEET_NAME);
  }
  
  const expectedHeaders = ['id', 'tracking', 'customer', 'status', 'history', 'details'];
  
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(expectedHeaders);
    sheet.getRange(1, 1, 1, expectedHeaders.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  } else {
    // Check if existing headers are complete and add missing ones
    const currentHeaders = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => h.toLowerCase());
    expectedHeaders.forEach((header) => {
      if (!currentHeaders.includes(header)) {
        // Add the missing header to the next empty column in the first row
        sheet.getRange(1, currentHeaders.length + 1).setValue(header);
        // After adding, refetch currentHeaders to include the new one for the next iteration
        currentHeaders.push(header);
      }
    });
  }
  return sheet;
}

function getHeaders(sheet) {
    if (sheet.getLastRow() === 0) return [];
    return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => h.toLowerCase());
}

