import { z } from 'zod';
import User from '../models/User.js';
import Product from '../models/Product.js';
import Rental from '../models/Rental.js';
import MaintenanceRequest from '../models/MaintenanceRequest.js';
import AppError from '../utils/AppError.js';

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Users list. Filters: ?role=vendor  ?search=kajal  ?page=1&limit=20
export const listUsers = async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Number(req.query.limit) || 20, 100);

  const filter = {};
  if (req.query.role) filter.role = String(req.query.role);
  if (req.query.search) {
    const rx = { $regex: escapeRegex(String(req.query.search)), $options: 'i' };
    filter.$or = [{ name: rx }, { email: rx }];
  }

  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    User.countDocuments(filter),
  ]);

  res.json({ items, total, page, pages: Math.ceil(total / limit) });
};

// Change the role of a user (this is how you make an admin)
export const changeRole = async (req, res) => {
  const { role } = z.object({ role: z.enum(['user', 'vendor', 'admin']) }).parse(req.body);

  if (req.params.id === String(req.user._id)) {
    throw new AppError('You cannot change your own role', 400);
  }

  const result = await User.updateOne({ _id: req.params.id }, { role });
  if (result.matchedCount === 0) throw new AppError('User not found', 404);

  res.json({ message: `Role changed to ${role}` });
};

// Rentals that have a damage charge or a dispute. Open disputes come first.
export const damageClaims = async (req, res) => {
  const rentals = await Rental.find({
    $or: [{ damageCharge: { $gt: 0 } }, { 'dispute.status': { $exists: true } }],
  })
    .populate('product', 'name')
    .populate('user', 'name email phone')
    .sort({ updatedAt: -1 });

  const isOpen = (r) => Number(r.dispute?.status === 'open');
  res.json([...rentals].sort((a, b) => isOpen(b) - isOpen(a)));
};

const damageSchema = z.object({
  damageCharge: z.number().nonnegative(),
  damageNote: z.string().trim().optional(),
  resolution: z.string().trim().max(500).optional(), // the decision for the customer
});

// Admin can fix the damage charge. When there is an open dispute, the admin must write the decision.
export const updateDamage = async (req, res) => {
  const data = damageSchema.parse(req.body);

  const rental = await Rental.findById(req.params.id);
  if (!rental) throw new AppError('Rental not found', 404);

  const hasOpenDispute = rental.dispute?.status === 'open';
  if (hasOpenDispute && !data.resolution) {
    throw new AppError('Please write your decision for the customer', 400);
  }

  rental.damageCharge = data.damageCharge;
  if (data.damageNote !== undefined) rental.damageNote = data.damageNote;

  if (hasOpenDispute) {
    rental.dispute.status = 'resolved';
    rental.dispute.resolution = data.resolution;
    rental.dispute.resolvedAt = new Date();
  }

  await rental.save();
  res.json(rental);
};

const round1 = (n) => Math.round(n * 10) / 10;

// Dashboard numbers (KPIs)
export const stats = async (req, res) => {
  const runningStatuses = ['active', 'return_requested']; // product is with the customer
  const heldStatuses = ['pending', 'confirmed', ...runningStatuses]; // product is not in stock

  // Orders of the last 6 months
  const now = new Date();
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));

  const [
    totalUsers,
    totalProducts,
    byStatus,
    mrrData,
    stockData,
    repeatData,
    resolveData,
    totalVendors,
    totalOrders,
    monthlyData,
    recentOrders,
  ] = await Promise.all([
    User.countDocuments(),
    Product.countDocuments({ isActive: true }),
    Rental.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Rental.aggregate([
      { $match: { status: { $in: runningStatuses } } },
      { $group: { _id: null, mrr: { $sum: '$monthlyRent' } } },
    ]),
    Product.aggregate([
      { $match: { isActive: true } },
      { $group: { _id: null, inStock: { $sum: '$stock' } } },
    ]),
    Rental.aggregate([
      { $match: { status: { $ne: 'cancelled' } } },
      { $group: { _id: '$user', orders: { $sum: 1 } } },
      {
        $group: {
          _id: null,
          customers: { $sum: 1 },
          repeat: { $sum: { $cond: [{ $gt: ['$orders', 1] }, 1, 0] } },
        },
      },
    ]),
    MaintenanceRequest.aggregate([
      { $match: { status: 'resolved', resolvedAt: { $exists: true } } },
      { $group: { _id: null, avgMs: { $avg: { $subtract: ['$resolvedAt', '$createdAt'] } } } },
    ]),
    User.countDocuments({ role: 'vendor' }),
    Rental.countDocuments(),
    Rental.aggregate([
      { $match: { createdAt: { $gte: since } } },
      {
        $group: {
          _id: {
            y: { $year: '$createdAt' },
            m: { $month: '$createdAt' },
          },
          count: { $sum: 1 },
        },
      },
    ]),
    Rental.find()
      .sort({ createdAt: -1 })
      .limit(5)
      .populate('product', 'name')
      .populate('user', 'name'),
  ]);

  // Monthly orders for the last 6 months
  const monthlyRentals = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(since.getUTCFullYear(), since.getUTCMonth() + i, 1));

    const found = monthlyData.find(
      (x) => x._id.y === d.getUTCFullYear() && x._id.m === d.getUTCMonth() + 1
    );

    return {
      label: d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }),
      count: found?.count ?? 0,
    };
  });


  // Turn [{_id:'active',count:3}, ...] into {active:3, ...}
  const rentalsByStatus = Object.fromEntries(byStatus.map((s) => [s._id, s.count]));
  const countOf = (list) => list.reduce((sum, s) => sum + (rentalsByStatus[s] || 0), 0);

  const held = countOf(heldStatuses);
  const inStock = stockData[0]?.inStock ?? 0;
  const customers = repeatData[0]?.customers ?? 0;
  const repeat = repeatData[0]?.repeat ?? 0;

  res.json({
    totalUsers,
    totalVendors,
    totalProducts,
    totalOrders,
    monthlyRentals,
    recentOrders,
    rentalsByStatus,
    activeRentals: countOf(runningStatuses),
    monthlyRecurringRevenue: mrrData[0]?.mrr ?? 0,
    productUtilizationPercent: held + inStock ? round1((held / (held + inStock)) * 100) : 0,
    customerRetentionPercent: customers ? round1((repeat / customers) * 100) : 0,
    avgMaintenanceResolutionHours: resolveData[0] ? round1(resolveData[0].avgMs / 36e5) : null,
  });
};

// One cell of a CSV file. A text that starts with = + - or @ could run as a formula in Excel,
// so we put a ' in front of it. Texts with a comma, a quote or a new line are put inside quotes.
const csvCell = (value) => {
  let text = '';
  if (value instanceof Date) text = value.toISOString().slice(0, 10);
  else if (value !== undefined && value !== null) text = String(value);

  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

// Report of all orders as a CSV file. Optional filter: ?status=active
export const rentalsReport = async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = String(req.query.status);

  const rentals = await Rental.find(filter)
    .sort({ createdAt: -1 })
    .limit(5000)
    .populate('product', 'name')
    .populate('user', 'name email')
    .populate('vendor', 'name businessName');

  const header = [
    'Order id', 'Order date', 'Customer', 'Customer email', 'Product', 'Vendor', 'City', 'Months',
    'Rent per month', 'Security deposit', 'Status', 'Payment status', 'Delivery date', 'Start date',
    'End date', 'Pickup date', 'Damage charge',
  ];

  const rows = rentals.map((r) => [
    r._id, r.createdAt, r.user?.name, r.user?.email, r.product?.name, r.vendor?.businessName || r.vendor?.name,
    r.deliveryAddress?.city, r.tenureMonths, r.monthlyRent, r.securityDeposit, r.status, r.paymentStatus,
    r.deliveryDate, r.startDate, r.endDate, r.pickupDate, r.damageCharge,
  ]);

  const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="rentease-orders-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send('\uFEFF' + csv); // the first character helps Excel to read the file as UTF-8
};