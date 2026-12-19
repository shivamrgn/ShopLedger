var test = require('node:test');
var assert = require('node:assert/strict');

var orders = require('../lib/orders');
var dates = require('../lib/dates');
var ledger = require('../lib/ledger');

test('orders.list sorts mixed DD/MM/YYYY dates newest first across months and years', function () {
  var db = {
    orders: [
      { id: 1001, date: '28/12/2021', status: 'completed' },
      { id: 1004, date: '30/01/2022', status: 'completed' },
      { id: 1008, date: '15/03/2022', status: 'completed' }
    ]
  };

  var sorted = orders.list(db, {});
  assert.deepEqual(
    sorted.map(function (o) { return o.id; }),
    [1008, 1004, 1001]
  );
});

test('orders.list filters DD/MM/YYYY orders using YYYY-MM-DD from/to date-picker inputs', function () {
  var db = {
    orders: [
      { id: 1001, date: '28/12/2021', status: 'completed' },
      { id: 1004, date: '30/01/2022', status: 'completed' },
      { id: 1008, date: '15/03/2022', status: 'completed' }
    ]
  };

  var filtered = orders.list(db, { from: '2022-01-01', to: '2022-02-28' });
  assert.deepEqual(
    filtered.map(function (o) { return o.id; }),
    [1004]
  );

  var crossYear = orders.list(db, { from: '2021-12-28', to: '2022-01-30' });
  assert.deepEqual(
    crossYear.map(function (o) { return o.id; }),
    [1004, 1001]
  );
});

test('dates.normalizeDateKey converts YYYY-MM-DD to DD/MM/YYYY and toSortableKey produces YYYYMMDD', function () {
  assert.equal(dates.normalizeDateKey('2022-01-30'), '30/01/2022');
  assert.equal(dates.normalizeDateKey('30/01/2022'), '30/01/2022');
  assert.equal(dates.toSortableKey('2022-01-30'), '20220130');
  assert.equal(dates.toSortableKey('28/12/2021'), '20211228');
});

test('ledger.recordSettlement handles numeric 500 cleanly for balance ₹1,232.01 -> ₹732.01', function () {
  var db = {
    nextSettlementId: 505,
    customers: [
      { id: 1, name: 'Meera Joshi', openingBalance: 0, totalBilled: 2432.01, totalSettled: 1200 }
    ],
    settlements: []
  };

  var res = ledger.recordSettlement(db, 1, 500, 'upi', 'Numeric test');
  assert.equal(res.ok, true);
  assert.equal(res.customer.totalSettled, 1700);
  assert.ok(Math.abs(res.customer.balance - 732.01) < 0.01);
});

test('ledger.recordSettlement coerces string "500" to number for balance ₹1,232.01 -> ₹732.01', function () {
  var db = {
    nextSettlementId: 505,
    customers: [
      { id: 1, name: 'Meera Joshi', openingBalance: 0, totalBilled: 2432.01, totalSettled: 1200 }
    ],
    settlements: []
  };

  var res = ledger.recordSettlement(db, 1, '500', 'upi', 'String test');
  assert.equal(res.ok, true);
  assert.equal(typeof res.customer.totalSettled, 'number');
  assert.equal(res.customer.totalSettled, 1700);
  assert.ok(Math.abs(res.customer.balance - 732.01) < 0.01);
});

test('ledger.recordSettlement rejects 0, negative, non-numeric, and overpayment amounts', function () {
  var db = {
    nextSettlementId: 505,
    customers: [
      { id: 1, name: 'Meera Joshi', openingBalance: 0, totalBilled: 2432.01, totalSettled: 1200 }
    ],
    settlements: []
  };

  assert.equal(ledger.recordSettlement(db, 1, 0, 'cash').ok, false);
  assert.equal(ledger.recordSettlement(db, 1, -100, 'cash').ok, false);
  assert.equal(ledger.recordSettlement(db, 1, 'abc', 'cash').ok, false);
  assert.equal(ledger.recordSettlement(db, 1, 1500, 'cash').ok, false);
  assert.equal(db.customers[0].totalSettled, 1200);
});
