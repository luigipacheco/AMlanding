// Run setup in the editor. A standalone project creates its own sheet once.
const TAB = 'Web IDE beta';
const HEADER = ['Requested at', 'Email', 'Robot or setup', 'Goal', 'Source', 'Consent'];
const TERMS = 'beta-v1';

function setup() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('SHEET_ID');
  const book = id ? SpreadsheetApp.openById(id) :
    SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.create('Animaquina Web IDE Beta Testers');
  const tab = book.getSheetByName(TAB) || book.insertSheet(TAB);
  if (!tab.getLastRow()) {
    tab.appendRow(HEADER);
    tab.setFrozenRows(1);
    tab.getRange(1, 1, 1, HEADER.length).setBackground('#d9ff00').setFontWeight('bold');
    tab.setColumnWidths(1, HEADER.length, 175);
    tab.setColumnWidth(2, 260);
    tab.setColumnWidth(4, 320);
  }
  checkColumns_(tab);
  props.setProperty('SHEET_ID', book.getId());
  console.log('Beta spreadsheet: ' + book.getUrl());
}

function checkColumns_(tab) {
  if (!tab || JSON.stringify(tab.getRange(1, 1, 1, HEADER.length).getValues()[0]) !== JSON.stringify(HEADER)) {
    throw Error('Check the Web IDE beta sheet header.');
  }
}

function result_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function textCell_(value, max) {
  if (value == null) return '';
  if (typeof value !== 'string' || value.length > max) throw Error('Invalid field.');
  const clean = value.replace(/[\x00-\x1f\x7f]/g, ' ').trim();
  return /^[=+@-]/.test(clean) ? "'" + clean : clean;
}

function doPost(e) {
  try {
    const raw = e.postData.contents;
    if (typeof raw !== 'string' || raw.length > 4096) throw Error('Invalid request.');
    const input = JSON.parse(raw);
    if (!input || input.contact || input.consent !== true || input.terms !== TERMS || typeof input.email !== 'string') {
      throw Error('Invalid signup.');
    }
    const email = input.email.trim().toLowerCase();
    if (email.length > 254 || !/^[a-z0-9][a-z0-9._%+'-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,63}$/.test(email)) {
      throw Error('Invalid email.');
    }
    const robot = textCell_(input.robot, 80);
    const goal = textCell_(input.goal, 240);
    const src = typeof input.src === 'string' && /^[a-z0-9_][a-z0-9_-]{0,39}$/i.test(input.src) ? input.src : 'direct';
    const props = PropertiesService.getScriptProperties();
    const url = props.getProperty('DISCORD_URL');
    if (!/^https:\/\/(?:discord\.gg\/|discord\.com\/invite\/)[a-zA-Z0-9_-]+\/?$/.test(url)) {
      throw Error('Missing invite.');
    }
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const tab = SpreadsheetApp.openById(props.getProperty('SHEET_ID')).getSheetByName(TAB);
      checkColumns_(tab);
      const rows = tab.getLastRow() - 1;
      const found = rows && tab.getRange(2, 2, rows, 1).createTextFinder(email)
        .matchEntireCell(true).matchCase(false).useRegularExpression(false).findNext();
      const now = new Date();
      const marker = 'Web IDE beta email v1 | Terms ' + TERMS + ' | ';
      const consent = marker + now.toISOString();
      if (!found) {
        tab.appendRow([now, email, robot, goal, src, consent]);
        SpreadsheetApp.flush();
      } else {
        // A returning tester can accept the terms without losing their original signup.
        const cell = tab.getRange(found.getRow(), HEADER.length);
        if (!String(cell.getValue()).startsWith(marker)) {
          cell.setValue(consent);
          SpreadsheetApp.flush();
        }
      }
    } finally {
      lock.releaseLock();
    }
    // Return the same result on retries. Never expose whether an email was registered.
    return result_({ok: true, discordUrl: url});
  } catch (_) {
    return result_({ok: false, error: 'Signup could not be confirmed.'});
  }
}
