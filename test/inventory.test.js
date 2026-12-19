var test = require('node:test');
var assert = require('node:assert/strict');

var inventory = require('../lib/inventory');
var orders = require('../lib/orders');

test('inventory.check allows selling the last sellable unit (stock 4, reserved 3, qty 1) and rejects qty 2', function () {
  var products = [{ id: 1, name: 'Test Rice', stock: 4, reserved: 3 }];

  assert.equal(inventory.getSellableStock(products[0]), 1);
  assert.equal(inventory.check(products, [{ id: 1, qty: 1 }]).ok, true);
  assert.equal(inventory.check(products, [{ id: 1, qty: 2 }]).ok, false);
  assert.equal(inventory.check(products, [{ id: 1, qty: 0 }]).ok, true);
});

test('inventory.reserve and orders.cancel restore stock once and leave reserved unchanged', function () {
  var items = [
    { id: 1, sku: 'GRN-001', name: 'Test Rice', hsn: '1006', price: 640, qty: 1 }
  ];
  var db = {
    nextOrderId: 1001,
    products: [{ id: 1, sku: 'GRN-001', name: 'Test Rice', hsn: '1006', price: 640, stock: 4, reserved: 3 }],
    orders: [],
    customers: []
  };

  var stockBefore = db.products[0].stock;
  var reservedBefore = db.products[0].reserved;
  assert.equal(stockBefore, 4);
  assert.equal(reservedBefore, 3);

  inventory.reserve(db.products, items);
  assert.equal(db.products[0].stock, 3);
  assert.equal(db.products[0].reserved, 3);

  var order = orders.add(db, {
    customer: 'Walk-in',
    paymentMode: 'cash',
    status: 'pending',
    items: items,
    subtotal: 640,
    discount: 0,
    tax: 32,
    total: 672
  });

  var cancelRes = orders.cancel(db, order.id, 'Customer changed mind');
  assert.equal(cancelRes.ok, true);
  assert.equal(cancelRes.order.status, 'cancelled');
  assert.equal(db.products[0].stock, stockBefore);
  assert.equal(db.products[0].reserved, reservedBefore);

  // Cancelling a second time must fail and not double-restore stock
  var secondCancel = orders.cancel(db, order.id, 'Duplicate cancel');
  assert.equal(secondCancel.ok, false);
  assert.equal(db.products[0].stock, stockBefore);
});
