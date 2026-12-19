var fs = require('fs');
var path = require('path');

var DEFAULT_DB_FILE = path.join(__dirname, '..', 'data', 'db.json');
var VERCEL_TMP_DB_FILE = path.join('/tmp', 'shopledger-db.json');

function getDbFile() {
  if (process.env.SHOPLEDGER_DB) {
    return path.resolve(process.env.SHOPLEDGER_DB);
  }
  if (process.env.VERCEL) {
    return VERCEL_TMP_DB_FILE;
  }
  return DEFAULT_DB_FILE;
}

function ensureDbExists(dbFile) {
  if (dbFile !== DEFAULT_DB_FILE && !fs.existsSync(dbFile)) {
    fs.mkdirSync(path.dirname(dbFile), { recursive: true });
    fs.copyFileSync(DEFAULT_DB_FILE, dbFile);
  }
}

function ensureStructure(db) {
  if (!db.products) db.products = [];
  if (!db.orders) db.orders = [];
  if (!db.customers) db.customers = [];
  if (!db.settlements) db.settlements = [];
  if (!db.auditLog) db.auditLog = [];
  if (!db.nextOrderId) db.nextOrderId = 1001;
  if (!db.nextSettlementId) db.nextSettlementId = 501;
  return db;
}

exports.read = function () {
  var dbFile = getDbFile();
  ensureDbExists(dbFile);
  var raw = fs.readFileSync(dbFile, 'utf8');
  var parsed = JSON.parse(raw);
  return ensureStructure(parsed);
};

exports.write = function (db) {
  var dbFile = getDbFile();
  ensureDbExists(dbFile);
  ensureStructure(db);
  var tmpFile = dbFile + '.tmp.' + process.pid;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2));
  fs.renameSync(tmpFile, dbFile);
};

exports.appendAudit = function (db, action, details) {
  if (!db.auditLog) db.auditLog = [];
  db.auditLog.unshift({
    ts: new Date().toISOString(),
    action: action,
    details: details || ''
  });
  if (db.auditLog.length > 100) {
    db.auditLog = db.auditLog.slice(0, 100);
  }
};
