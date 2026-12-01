import mongoose from 'mongoose';

const rentalSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User', required: true
        },
        product: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Product', required: true
        },
        vendor: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User', required: true
        },

        // Save price details at the time of order, so old orders do not change if the product price changes
        tenureMonths: {
            type: Number,
            required: true
        },
        monthlyRent: {
            type: Number,
            required: true
        },
        securityDeposit: {
            type: Number,
            required: true
        },

        deliveryAddress: {
            line1: {
                type: String,
                required: true
            },
            city: {
                type: String,
                required: true
            },
            pincode: {
                type: String,
                required: true
            },
        },
        deliveryDate: {
            type: Date,
            required: true
        },
        startDate: Date,
        endDate: Date,
        pickupDate: Date,

        status: {
            type: String,
            enum: ['pending', 'confirmed', 'active', 'return_requested', 'returned', 'cancelled'],
            default: 'pending',
        },

        // Filled by vendor when the product comes back
        damageNote: String,
        damageCharge: {
            type: Number,
            default: 0
        },

        // The customer can dispute a damage charge. The admin decides.
        dispute: {
            reason: String,
            status: { type: String, enum: ['open', 'resolved'] },
            raisedAt: Date,
            resolution: String, // the decision of the admin
            resolvedAt: Date,
        },
        // Payment. Only "pay on delivery" works now. Online payment can be added later.
        paymentMethod: { type: String, enum: ['pay_on_delivery', 'online'], default: 'pay_on_delivery' },
        paymentStatus: { type: String, enum: ['pending', 'paid', 'refunded'], default: 'pending' },

        // The customer can ask to keep the product for more months
        extension: {
            months: Number,
            status: { type: String, enum: ['pending', 'approved', 'rejected'] },
            requestedAt: Date,
        },
    },
    { timestamps: true }
);

// Indexes make these searches fast
rentalSchema.index({ user: 1, createdAt: -1 });
rentalSchema.index({ vendor: 1, status: 1 });

export default mongoose.model('Rental', rentalSchema);