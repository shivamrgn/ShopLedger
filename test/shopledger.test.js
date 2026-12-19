var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('fs');
var os = require('os');
var path = require('path');
var http = require('http');

var tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shopledger-test-'));
var tmpDbPath = path.join(tmpDir, 'db.json');
var seedDbPath = path.join(__dirname, '..', 'data', 'db.json');
fs.copyFileSync(seedDbPath, tmpDbPath);

process.env.SHOPLEDGER_DB = tmpDbPath;

var app = require('../server');
var store = require('../lib/store');
var inventory = require('../lib/inventory');
var orders = require('../lib/orders');
var ledger = require('../lib/ledger');
var dates = require('../lib/dates');
var reports = require('../lib/reports');
var invoice = require('../lib/invoice');
var pricing = require('../lib/pricing');

var server;
var baseUrl;

function resetDb() {
  fs.copyFileSync(seedDbPath, tmpDbPath);
}

function request(method, urlPath, body) {
  return new Promise(function (resolve, reject) {
    var payload = body ? JSON.stringify(body) : null;
    var req = http.request(baseUrl + urlPath, {
      method: method,
      headers: payload ? {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      } : {}
    }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        var text = Buffer.concat(chunks).toString('utf8');
        var json = null;
        try { json = JSON.parse(text); } catch (e) {}
        resolve({ status: res.statusCode, text: text, json: json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test.before(function () {
  return new Promise(function (resolve) {
    server = app.listen(0, function () {
      var addr = server.address();
      baseUrl = 'http://127.0.0.1:' + addr.port;
      resolve();
    });
  });
});

test.after(function () {
  return new Promise(function (resolve) {
    server.close(function () {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      resolve();
    });
  });
});

test('inventory.check allows selling exact sellable stock and rejects one more', function () {
  var products = [{ id: 1, name: 'Rice', stock: 12, reserved: 2 }]; // sellable = 10
  assert.equal(inventory.check(products, [{ id: 1, qty: 10 }]).ok, true);
  assert.equal(inventory.check(products, [{ id: 1, qty: 11 }]).ok, false);
  // Duplicate line items for same product must not bypass stock limit
  assert.equal(inventory.check(products, [{ id: 1, qty: 6 }, { id: 1, qty: 5 }]).ok, false);
});

test('order creation and cancellation restores stock and reverses Khata debit', async function () {
  resetDb();
  var beforeDb = store.read();
  var prodBefore = inventory.find(beforeDb.products, 1);
  var sellableBefore = inventory.getSellableStock(prodBefore);
  var custBefore = ledger.findCustomer(beforeDb, 1);
  var balBefore = custBefore.openingBalance + custBefore.totalBilled - custBefore.totalSettled;

  // Buy exact sellable quantity on Khata? Use qty 2 so it stays within credit limit
  var createRes = await request('POST', '/api/orders', {
    items: [{ id: 1, qty: 2 }],
    customerId: 1,
    paymentMode: 'khata',
    status: 'completed'
  });
  assert.equal(createRes.status, 201);
  var orderId = createRes.json.id;

  var midDb = store.read();
  var prodMid = inventory.find(midDb.products, 1);
  assert.equal(prodMid.stock, prodBefore.stock - 2);
  assert.equal(prodMid.reserved, prodBefore.reserved);

  var cancelRes = await request('POST', '/api/orders/' + orderId + '/cancel', { reason: 'Test cancel' });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.json.status, 'cancelled');

  var afterDb = store.read();
  var prodAfter = inventory.find(afterDb.products, 1);
  assert.equal(prodAfter.stock, prodBefore.stock);
  assert.equal(inventory.getSellableStock(prodAfter), sellableBefore);

  var custAfter = ledger.findCustomer(afterDb, 1);
  var balAfter = custAfter.openingBalance + custAfter.totalBilled - custAfter.totalSettled;
  assert.ok(Math.abs(balAfter - balBefore) < 0.01);
});

test('POST /api/orders rejects invalid qty (0, negative, non-integer) and invalid initial status', async function () {
  resetDb();
  var r0 = await request('POST', '/api/orders', { items: [{ id: 1, qty: 0 }] });
  assert.equal(r0.status, 400);

  var rNeg = await request('POST', '/api/orders', { items: [{ id: 1, qty: -2 }] });
  assert.equal(rNeg.status, 400);

  var rFloat = await request('POST', '/api/orders', { items: [{ id: 1, qty: 1.5 }] });
  assert.equal(rFloat.status, 400);

  var rCancelled = await request('POST', '/api/orders', {
    items: [{ id: 1, qty: 1 }],
    status: 'cancelled'
  });
  assert.equal(rCancelled.status, 400);
});

test('POST /api/orders allows selling exact last sellable unit', async function () {
  resetDb();
  var db = store.read();
  var p = inventory.find(db.products, 1);
  var sellable = inventory.getSellableStock(p);

  var res = await request('POST', '/api/orders', {
    items: [{ id: 1, qty: sellable }],
    paymentMode: 'cash'
  });
  assert.equal(res.status, 201);

  var afterDb = store.read();
  var pAfter = inventory.find(afterDb.products, 1);
  assert.equal(inventory.getSellableStock(pAfter), 0);
});

test('ledger.recordSettlement coerces string amounts and rejects overpayment', async function () {
  resetDb();
  var db = store.read();
  var cust = ledger.listCustomers(db)[0];
  var res = await request('POST', '/api/customers/' + cust.id + '/settle', {
    amount: '100.50',
    mode: 'upi',
    note: 'Partial'
  });
  assert.equal(res.status, 201);
  assert.equal(typeof res.json.customer.totalSettled, 'number');
  assert.ok(Math.abs(res.json.customer.totalSettled - (cust.totalSettled + 100.50)) < 0.01);

  var overRes = await request('POST', '/api/customers/' + cust.id + '/settle', {
    amount: String(res.json.customer.balance + 500),
    mode: 'cash'
  });
  assert.equal(overRes.status, 400);
});

test('orders.list filters and sorts DD/MM/YYYY dates chronologically across months and years', function () {
  var db = {
    orders: [
      { id: 1, date: '28/12/2021', status: 'completed' },
      { id: 2, date: '05/01/2022', status: 'completed' },
      { id: 3, date: '15/03/2022', status: 'completed' },
      { id: 4, date: '02/02/2022', status: 'completed' }
    ]
  };

  var sorted = orders.list(db, {});
  assert.deepEqual(sorted.map(function (o) { return o.id; }), [3, 4, 2, 1]);

  var filtered = orders.list(db, { from: '2021-12-30', to: '2022-02-15' });
  assert.deepEqual(filtered.map(function (o) { return o.id; }), [4, 2]);
  assert.equal(dates.toSortableKey('05/01/2022'), '20220105');
});

test('invoice.computeInvoiceFigures matches pricing.computeTotals and GST reconciliation has 0 mismatches', async function () {
  resetDb();
  var db = store.read();
  var recon = reports.getGstReconciliation(db);
  assert.equal(recon.mismatchCount, 0);
  assert.equal(recon.totalDelta, 0);

  var sampleOrder = db.orders[1];
  var inv = invoice.computeInvoiceFigures(sampleOrder);
  var canon = pricing.computeTotals(sampleOrder.items, sampleOrder.coupon);
  assert.equal(inv.total, canon.total);
  assert.equal(inv.tax, canon.tax);
  assert.equal(inv.discount, canon.discount);

  var htmlRes = await request('GET', '/orders/' + sampleOrder.id + '/invoice');
  assert.equal(htmlRes.status, 200);
  assert.equal(htmlRes.text.indexOf('Accountant Reconciliation Notice'), -1);
});

test('GET /api/admin/export fails closed when ADMIN_KEY is unset', async function () {
  var res = await request('GET', '/api/admin/export?key=anything');
  assert.equal(res.status, 503);
});
