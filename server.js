const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const { CloudinaryStorage } = require('multer-storage-cloudinary');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static('public'));

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '98002448';
const MONGODB_URI = process.env.MONGODB_URI;

// --- Cloudinary কনফিগারেশন ---
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

const storage = new CloudinaryStorage({
    cloudinary: cloudinary,
    params: {
        folder: 'gadget-cargo-bd',
        allowed_formats: ['jpg', 'jpeg', 'png', 'webp', 'gif']
    }
});

const upload = multer({
    storage: storage,
    limits: { fileSize: 10 * 1024 * 1024 }
});

// --- MongoDB Atlas কানেকশন ---
if (MONGODB_URI) {
    mongoose.connect(MONGODB_URI)
        .then(() => console.log('MongoDB Atlas connected successfully!'))
        .catch(err => console.error('MongoDB connection error:', err));
} else {
    console.error('ERROR: MONGODB_URI environment variable is missing!');
}

// --- ডিফল্ট ভ্যালু ---
const DEFAULT_CATEGORIES = [
    'স্মার্টওয়াচ',
    'ইয়ারবাড',
    'চার্জার',
    'পাওয়ার ব্যাংক',
    'অন্যান্য'
];

const DEFAULT_SETTINGS = {
    deliveryCharge: 120,
    facebookUrl: '',
    tiktokUrl: '',
    logoUrl: '',
    categories: DEFAULT_CATEGORIES
};

// --- Mongoose Schemas ---
const settingSchema = new mongoose.Schema({
    key: { type: String, default: 'main', unique: true },
    deliveryCharge: { type: Number, default: 120 },
    facebookUrl: { type: String, default: '' },
    tiktokUrl: { type: String, default: '' },
    logoUrl: { type: String, default: '' },
    categories: { type: [String], default: DEFAULT_CATEGORIES }
});

const adSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true },
    title: { type: String, default: '' },
    link: { type: String, default: '' },
    image: { type: String, required: true },
    createdAt: { type: String, default: '' },
    createdAtTs: { type: Number, default: () => Date.now() }
});

const productSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true },
    name: { type: String, default: '' },
    category: { type: String, default: 'অন্যান্য' },
    price: { type: Number, default: 0 },
    description: { type: String, default: '' },
    images: { type: [String], default: [] },
    image: { type: String, default: '' },
    createdAtTs: { type: Number, default: () => Date.now() }
});

const orderSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true },
    trackingId: { type: String, required: true, unique: true },
    date: { type: String, default: '' },
    customerName: { type: String, default: '' },
    customerPhone: { type: String, default: '' },
    address: { type: String, default: '' },
    paymentMethod: { type: String, default: 'Cash on Delivery' },
    senderNumber: { type: String, default: '' },
    trxId: { type: String, default: '' },
    items: { type: Array, default: [] },
    productName: { type: String, default: '' },
    quantity: { type: Number, default: 1 },
    subtotal: { type: Number, default: 0 },
    deliveryCharge: { type: Number, default: 120 },
    total: { type: Number, default: 0 },
    price: { type: Number, default: 0 },
    status: { type: String, default: 'Pending' },
    rejectReason: { type: String, default: '' },
    createdAtTs: { type: Number, default: () => Date.now() }
});

const Setting = mongoose.model('Setting', settingSchema);
const Ad = mongoose.model('Ad', adSchema);
const Product = mongoose.model('Product', productSchema);
const Order = mongoose.model('Order', orderSchema);

// --- হেল্পার ফাংশন ---
async function getSettings() {
    let doc = await Setting.findOne({ key: 'main' }).lean();
    if (!doc) {
        const created = await Setting.create({ key: 'main', ...DEFAULT_SETTINGS });
        doc = created.toObject();
    }
    const charge = Number(doc.deliveryCharge);
    const cats = Array.isArray(doc.categories) && doc.categories.length > 0
        ? doc.categories.map(c => String(c).trim()).filter(Boolean)
        : DEFAULT_CATEGORIES;

    return {
        deliveryCharge: Number.isFinite(charge) && charge >= 0 ? charge : 120,
        facebookUrl: typeof doc.facebookUrl === 'string' ? doc.facebookUrl.trim() : '',
        tiktokUrl: typeof doc.tiktokUrl === 'string' ? doc.tiktokUrl.trim() : '',
        logoUrl: typeof doc.logoUrl === 'string' ? doc.logoUrl.trim() : '',
        categories: Array.from(new Set(cats))
    };
}

function normalizeProduct(p) {
    const imgs = Array.isArray(p.images) && p.images.length > 0
        ? p.images
        : (p.image ? [p.image] : []);
    return {
        id: p.id,
        name: p.name || '',
        category: String(p.category || 'অন্যান্য').trim() || 'অন্যান্য',
        price: Number(p.price) || 0,
        description: p.description || '',
        images: imgs,
        image: imgs[0] || ''
    };
}

async function generateUniqueTrackingId() {
    let code = '';
    let exists = true;
    while (exists) {
        const num = Math.floor(100000 + Math.random() * 900000);
        code = `GC-${num}`;
        const found = await Order.findOne({ trackingId: code }).lean();
        exists = !!found;
    }
    return code;
}

// --- অ্যাডমিন লগইন ও মিডলওয়্যার ---
app.post('/api/admin/login', (req, res) => {
    const { password } = req.body;
    if (password && password === ADMIN_PASSWORD) {
        return res.json({ success: true, token: ADMIN_PASSWORD });
    }
    return res.status(401).json({ success: false, message: 'পাসওয়ার্ড ভুল হয়েছে!' });
});

function checkAdmin(req, res, next) {
    const token = req.headers['x-admin-token'];
    if (token === ADMIN_PASSWORD) {
        return next();
    }
    return res.status(401).json({ success: false, message: 'অনুমতি নেই! আগে লগইন করুন।' });
}

// --- সেটিংস, সোশ্যাল লিংক, লোগো ও ক্যাটাগরি API ---
app.get('/api/settings', async (req, res) => {
    try {
        const settings = await getSettings();
        res.json(settings);
    } catch (err) {
        res.status(500).json({ success: false, message: 'সেটিংস লোড করা যায়নি' });
    }
});

app.put('/api/settings', checkAdmin, async (req, res) => {
    try {
        const current = await getSettings();
        const body = req.body || {};

        let nextCharge = current.deliveryCharge;
        if (body.deliveryCharge !== undefined) {
            const parsedCharge = Number(body.deliveryCharge);
            if (!Number.isFinite(parsedCharge) || parsedCharge < 0) {
                return res.status(400).json({ success: false, message: 'সঠিক ডেলিভারি চার্জ দিন (0 বা তার বেশি)' });
            }
            nextCharge = parsedCharge;
        }

        const nextFacebook = body.facebookUrl !== undefined ? String(body.facebookUrl).trim() : current.facebookUrl;
        const nextTiktok = body.tiktokUrl !== undefined ? String(body.tiktokUrl).trim() : current.tiktokUrl;
        const nextLogoUrl = body.logoUrl !== undefined ? String(body.logoUrl).trim() : current.logoUrl;

        let nextCategories = current.categories;
        if (Array.isArray(body.categories)) {
            const cleaned = body.categories.map(c => String(c).trim()).filter(Boolean);
            if (cleaned.length > 0) {
                nextCategories = Array.from(new Set(cleaned));
            }
        }

        const updated = {
            deliveryCharge: nextCharge,
            facebookUrl: nextFacebook,
            tiktokUrl: nextTiktok,
            logoUrl: nextLogoUrl,
            categories: nextCategories
        };

        await Setting.findOneAndUpdate({ key: 'main' }, updated, { upsert: true, new: true });
        res.json({ success: true, settings: updated });
    } catch (err) {
        res.status(500).json({ success: false, message: 'সেটিংস আপডেট হয়নি' });
    }
});

app.post('/api/categories', checkAdmin, async (req, res) => {
    try {
        const newCat = String((req.body && req.body.name) || '').trim();
        if (!newCat) {
            return res.status(400).json({ success: false, message: 'ক্যাটাগরির নাম লিখুন!' });
        }
        const settings = await getSettings();
        if (!settings.categories.includes(newCat)) {
            settings.categories.push(newCat);
            await Setting.findOneAndUpdate({ key: 'main' }, { categories: settings.categories }, { upsert: true });
        }
        res.json({ success: true, categories: settings.categories });
    } catch (err) {
        res.status(500).json({ success: false, message: 'ক্যাটাগরি যোগ করা যায়নি' });
    }
});

app.post('/api/logo', checkAdmin, upload.single('logo'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'লোগোর ছবি সিলেক্ট করুন!' });
        }
        const logoUrl = req.file.path; // Cloudinary URL
        const current = await getSettings();
        const updated = { ...current, logoUrl };
        await Setting.findOneAndUpdate({ key: 'main' }, { logoUrl }, { upsert: true });
        res.json({ success: true, logoUrl, settings: updated });
    } catch (err) {
        res.status(500).json({ success: false, message: 'লোগো আপলোড হয়নি' });
    }
});

app.delete('/api/logo', checkAdmin, async (req, res) => {
    try {
        const current = await getSettings();
        const updated = { ...current, logoUrl: '' };
        await Setting.findOneAndUpdate({ key: 'main' }, { logoUrl: '' }, { upsert: true });
        res.json({ success: true, settings: updated });
    } catch (err) {
        res.status(500).json({ success: false, message: 'লোগো মুছে ফেলা যায়নি' });
    }
});

// --- অ্যাড ব্যানার (800x500) API ---
app.get('/api/ads', async (req, res) => {
    try {
        const ads = await Ad.find().sort({ createdAtTs: -1 }).lean();
        res.json(ads);
    } catch (err) {
        res.status(500).json([]);
    }
});

app.post('/api/ads', checkAdmin, upload.single('image'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'অ্যাডের ছবি আবশ্যক!' });
        }
        const newAd = await Ad.create({
            id: Date.now().toString(),
            title: String((req.body && req.body.title) || '').trim(),
            link: String((req.body && req.body.link) || '').trim(),
            image: req.file.path, // Cloudinary URL
            createdAt: new Date().toLocaleString('bn-BD'),
            createdAtTs: Date.now()
        });
        const ads = await Ad.find().sort({ createdAtTs: -1 }).lean();
        res.json({ success: true, ad: newAd, ads });
    } catch (err) {
        res.status(500).json({ success: false, message: 'অ্যাড আপলোড হয়নি' });
    }
});

app.delete('/api/ads/:id', checkAdmin, async (req, res) => {
    try {
        await Ad.deleteOne({ id: req.params.id });
        const ads = await Ad.find().sort({ createdAtTs: -1 }).lean();
        res.json({ success: true, ads });
    } catch (err) {
        res.status(500).json({ success: false, message: 'অ্যাড ডিলিট হয়নি' });
    }
});

// --- প্রোডাক্ট API ---
app.get('/api/products', async (req, res) => {
    try {
        const categoryFilter = String(req.query.category || '').trim();
        const query = (categoryFilter && categoryFilter !== 'সব পণ্য' && categoryFilter !== 'all')
            ? { category: categoryFilter }
            : {};
        const products = await Product.find(query).sort({ createdAtTs: -1 }).lean();
        res.json(products.map(normalizeProduct));
    } catch (err) {
        res.status(500).json([]);
    }
});

app.post('/api/products', checkAdmin, upload.array('images', 6), async (req, res) => {
    try {
        const { name, price, description, category } = req.body;
        const uploadedImages = (req.files || []).map(file => file.path); // Cloudinary URLs
        if (uploadedImages.length === 0 && req.body.image) {
            uploadedImages.push(req.body.image);
        }

        const created = await Product.create({
            id: Date.now().toString(),
            name: (name || '').trim(),
            category: (category || 'অন্যান্য').trim() || 'অন্যান্য',
            price: Number(price) || 0,
            description: (description || '').trim(),
            images: uploadedImages,
            image: uploadedImages[0] || '',
            createdAtTs: Date.now()
        });

        res.json({ success: true, product: normalizeProduct(created.toObject()) });
    } catch (err) {
        res.status(500).json({ success: false, message: 'পণ্য যোগ করা যায়নি' });
    }
});

app.put('/api/products/:id', checkAdmin, upload.array('images', 6), async (req, res) => {
    try {
        const { id } = req.params;
        const { name, price, description, category, existingImages } = req.body;

        const existing = await Product.findOne({ id }).lean();
        if (!existing) {
            return res.status(404).json({ success: false, message: 'পণ্য পাওয়া যায়নি' });
        }

        const currentNormalized = normalizeProduct(existing);
        let keptImages = currentNormalized.images;

        if (typeof existingImages === 'string') {
            try {
                const parsed = JSON.parse(existingImages);
                if (Array.isArray(parsed)) {
                    keptImages = parsed;
                }
            } catch (e) {
                // আগের ছবিই থাকবে
            }
        }

        const newUploaded = (req.files || []).map(file => file.path); // Cloudinary URLs
        const finalImages = [...keptImages, ...newUploaded];

        const updatedData = {
            name: name !== undefined ? String(name).trim() : existing.name,
            category: category !== undefined ? (String(category).trim() || 'অন্যান্য') : currentNormalized.category,
            price: price !== undefined ? Number(price) : existing.price,
            description: description !== undefined ? String(description).trim() : existing.description,
            images: finalImages.length > 0 ? finalImages : currentNormalized.images,
            image: finalImages[0] || currentNormalized.image || ''
        };

        const updated = await Product.findOneAndUpdate({ id }, updatedData, { new: true }).lean();
        res.json({ success: true, product: normalizeProduct(updated) });
    } catch (err) {
        res.status(500).json({ success: false, message: 'পণ্য আপডেট হয়নি' });
    }
});

app.delete('/api/products/:id', checkAdmin, async (req, res) => {
    try {
        await Product.deleteOne({ id: req.params.id });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ success: false, message: 'পণ্য ডিলিট হয়নি' });
    }
});

// --- অর্ডার API ---
app.get('/api/orders', checkAdmin, async (req, res) => {
    try {
        const q = String(req.query.q || '').trim().toLowerCase();
        const orders = await Order.find().sort({ createdAtTs: -1 }).lean();
        if (!q) {
            return res.json(orders);
        }
        const filtered = orders.filter(o => {
            const track = String(o.trackingId || '').toLowerCase();
            const phone = String(o.customerPhone || '').toLowerCase();
            const name = String(o.customerName || '').toLowerCase();
            return track.includes(q) || phone.includes(q) || name.includes(q);
        });
        res.json(filtered);
    } catch (err) {
        res.status(500).json([]);
    }
});

app.get('/api/orders/customer', async (req, res) => {
    try {
        const phone = String(req.query.phone || '').trim();
        const trackingId = String(req.query.trackingId || '').trim().toUpperCase();
        const orders = await Order.find().sort({ createdAtTs: -1 }).lean();

        if (trackingId) {
            const matchedByCode = orders.filter(o => String(o.trackingId || '').toUpperCase() === trackingId);
            return res.json(matchedByCode);
        }

        if (!phone) {
            return res.json([]);
        }

        const cleanTarget = phone.replace(/\D/g, '');
        const matched = orders.filter(o => {
            const cleanOrderPhone = String(o.customerPhone || '').replace(/\D/g, '');
            return (cleanTarget && (cleanOrderPhone === cleanTarget || cleanOrderPhone.endsWith(cleanTarget))) ||
                   String(o.trackingId || '').toUpperCase() === phone.toUpperCase();
        });
        res.json(matched);
    } catch (err) {
        res.status(500).json([]);
    }
});

app.post('/api/orders', async (req, res) => {
    try {
        const { deliveryCharge } = await getSettings();
        const body = req.body || {};
        let items = [];

        if (Array.isArray(body.items) && body.items.length > 0) {
            items = body.items.map(item => ({
                id: item.id || '',
                name: String(item.name || 'পণ্য'),
                price: Math.max(0, Number(item.price) || 0),
                quantity: Math.max(1, parseInt(item.quantity, 10) || 1),
                image: item.image || ''
            }));
        } else {
            const qty = Math.max(1, parseInt(body.quantity, 10) || 1);
            const unitPrice = Math.max(0, Number(body.unitPrice ?? body.price) || 0);
            items = [{
                id: body.productId || '',
                name: String(body.productName || 'পণ্য'),
                price: unitPrice,
                quantity: qty,
                image: body.image || ''
            }];
        }

        const subtotal = items.reduce((sum, item) => sum + (item.price * item.quantity), 0);
        const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
        const totalAmount = subtotal + deliveryCharge;
        const summaryText = items.map(i => `${i.name} × ${i.quantity}`).join(', ');
        const trackingId = await generateUniqueTrackingId();

        const newOrder = await Order.create({
            id: Date.now().toString(),
            trackingId,
            date: new Date().toLocaleString('bn-BD'),
            customerName: String(body.customerName || '').trim(),
            customerPhone: String(body.customerPhone || '').trim(),
            address: String(body.address || '').trim(),
            paymentMethod: String(body.paymentMethod || 'Cash on Delivery'),
            senderNumber: String(body.senderNumber || '').trim(),
            trxId: String(body.trxId || '').trim(),
            items,
            productName: body.productName || summaryText,
            quantity: totalQuantity,
            subtotal,
            deliveryCharge,
            total: totalAmount,
            price: totalAmount,
            status: 'Pending',
            rejectReason: '',
            createdAtTs: Date.now()
        });

        res.json({ success: true, trackingId, order: newOrder });
    } catch (err) {
        res.status(500).json({ success: false, message: 'অর্ডার সেভ হয়নি' });
    }
});

app.post('/api/orders/:id/cancel', async (req, res) => {
    try {
        const { id } = req.params;
        const phone = String(req.body.customerPhone || '').trim().replace(/\D/g, '');
        const order = await Order.findOne({ id });

        if (!order) {
            return res.status(404).json({ success: false, message: 'অর্ডার পাওয়া যায়নি' });
        }

        const orderPhone = String(order.customerPhone || '').replace(/\D/g, '');
        if (phone && orderPhone && orderPhone !== phone && !orderPhone.endsWith(phone)) {
            return res.status(403).json({ success: false, message: 'ফোন নম্বর মিলছে না!' });
        }

        if (order.status !== 'Pending') {
            return res.status(400).json({
                success: false,
                message: `অর্ডারটি ইতিমধ্যে "${order.status}" অবস্থায় আছে, তাই ক্যান্সেল করা যাচ্ছে না।`
            });
        }

        order.status = 'Cancelled';
        await order.save();
        res.json({ success: true, order });
    } catch (err) {
        res.status(500).json({ success: false, message: 'অর্ডার ক্যান্সেল হয়নি' });
    }
});

app.patch('/api/orders/:id/status', checkAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const allowedStatuses = ['Pending', 'Delivered', 'Rejected', 'Cancelled'];
        const nextStatus = String(req.body.status || '').trim();
        const rejectReason = String(req.body.rejectReason || '').trim();

        if (!allowedStatuses.includes(nextStatus)) {
            return res.status(400).json({ success: false, message: 'অবৈধ স্ট্যাটাস!' });
        }

        const order = await Order.findOne({ id });
        if (!order) {
            return res.status(404).json({ success: false, message: 'অর্ডার পাওয়া যায়নি' });
        }

        order.status = nextStatus;
        order.rejectReason = nextStatus === 'Rejected'
            ? (rejectReason || 'শিপমেন্ট বা অর্ডারটি বাতিল করা হয়েছে।')
            : '';
        await order.save();
        res.json({ success: true, order });
    } catch (err) {
        res.status(500).json({ success: false, message: 'স্ট্যাটাস আপডেট হয়নি' });
    }
});

app.delete('/api/orders/:id', checkAdmin, async (req, res) => {
    try {
        await Order.deleteOne({ id: req.params.id });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ success: false, message: 'অর্ডার ডিলিট হয়নি' });
    }
});

app.listen(PORT, () => {
    console.log(`Gadget Cargo BD server cholche: http://localhost:${PORT}`);
});
