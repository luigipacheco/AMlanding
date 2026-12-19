// Run with Node. All spreadsheet operations stay in memory.
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function fixture(standalone = false) {
  const rows = [];
  const props = { DISCORD_URL: 'https://discord.gg/example' };
  const sheet = {
    getLastRow: () => rows.length,
    appendRow: row => rows.push(row),
    setFrozenRows() {}, setColumnWidths() {}, setColumnWidth() {},
    getRange(r, c, count, width) {
      return {
        setBackground() {return this}, setFontWeight() {},
        getValue: () => rows[r-1][c-1],
        setValue: value => {rows[r-1][c-1] = value},
        getValues: () => rows.slice(r-1, r-1+count).map(row => row.slice(c-1, c-1+width)),
        createTextFinder(email) {
          return {
            matchEntireCell() {return this}, matchCase() {return this}, useRegularExpression() {return this},
            findNext: () => {
              const index = rows.slice(r-1, r-1+count).findIndex(row => row[c-1].toLowerCase() === email);
              return index < 0 ? null : {getRow: () => r + index};
            }
          };
        }
      };
    }
  };
  let created = 0, tabExists = false;
  const book = {
    getId: () => 'local', getUrl: () => 'https://example.org/local',
    getSheetByName: () => tabExists ? sheet : null,
    insertSheet(name) {assert.equal(name, 'Web IDE beta'); tabExists = true; return sheet}
  };
  let held = false;
  const context = vm.createContext({
    PropertiesService: {getScriptProperties: () => ({
      setProperty: (k,v) => props[k] = v, getProperty: k => props[k]
    })},
    LockService: {getScriptLock: () => ({
      waitLock() {assert(!held); held = true}, releaseLock() {held = false}
    })},
    ContentService: {MimeType: {JSON: 'json'}, createTextOutput: text => ({setMimeType: () => text})},
    SpreadsheetApp: {
      getActiveSpreadsheet: () => standalone ? null : book,
      create() {created++; return book},
      openById(id) {assert.equal(id,'local');return book}, flush() {}
    }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8'), context);
  context.setup();
  context.setup();
  assert.equal(created, standalone ? 1 : 0);
  assert.equal(props.SHEET_ID, 'local');
  assert.equal(rows.length, 1);
  const post = data => {
    const result = context.doPost({postData: {contents: JSON.stringify(data)}});
    assert(!held);
    return JSON.parse(result);
  };
  return {post, rows, props, sheet};
}
module.exports = fixture;

if (require.main === module) {
  assert(fixture(true).post({email: 'standalone@example.org', consent: true, terms: 'beta-v2'}).ok);
  const {post, rows, props, sheet} = fixture();
  const valid = {email: 'Luigi+TEST@example.org', consent: true, terms:'beta-v2', src: 'ig_petal', robot: '=1+1', goal: 'test'};
  for (const bad of [{email:'invalid'}, {consent:false}, {terms:undefined}, {terms:false}, {terms:'beta-v1'}, {contact:'bot'}, {robot:'a'.repeat(81)}, {goal:'a'.repeat(241)}]) {
    const r = post({...valid, ...bad});
    assert(!r.ok && !r.discordUrl);
  }
  assert.equal(rows.length,1);
  const saved = post(valid);
  assert.deepEqual(saved, {ok:true, discordUrl:props.DISCORD_URL});
  assert.deepEqual(saved, post({...valid,email:valid.email.toLowerCase()}));
  assert.equal(rows.length,2);
  assert.equal(rows[1][1], 'luigi+test@example.org');
  assert.equal(rows[1][2], "'=1+1");
  assert.equal(rows[1][4], 'ig_petal');
  assert.match(rows[1][5], /^Web IDE beta email v1 \| Terms beta-v2 \| \d{4}-.*Z$/);
  rows[1][5] = 'Web IDE beta email v1';
  assert(!post({...valid,terms:undefined}).ok);
  assert.equal(rows[1][5], 'Web IDE beta email v1');
  assert(post({...valid,src:'repeat'}).ok);
  assert.equal(rows.length,2);
  assert.equal(rows[1][4], 'ig_petal');
  assert.match(rows[1][5], /Terms beta-v2/);
  rows[1][5] = 'Web IDE beta email v1 | Terms beta-v1 | 2026-12-19T00:00:00.000Z';
  assert(!post({...valid,terms:'beta-v1'}).ok);
  assert.match(rows[1][5], /Terms beta-v1/);
  assert(post(valid).ok);
  assert.match(rows[1][5], /Terms beta-v2/);
  assert.equal(rows.length,2);
  rows[1][5] = 'Web IDE beta email v1 | Terms beta-v2 | 2026-12-19T00:00:00.000Z';
  assert(post(valid).ok);
  assert.equal(rows[1][5], 'Web IDE beta email v1 | Terms beta-v2 | 2026-12-19T00:00:00.000Z');
  props.DISCORD_URL = 'https://discord.gg.evil.example/invite';
  assert(!post(valid).discordUrl);
  props.DISCORD_URL = saved.discordUrl;
  sheet.appendRow = () => {throw Error('write failure')};
  const failed = post({...valid,email:'new@example.org'});
  assert(!failed.ok && !failed.discordUrl);
  console.log('Beta checks passed.');
}
