const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const app = express();
const PORT = process.env.PORT || 3000;

if (!fs.existsSync('uploads')) {
    fs.mkdirSync('uploads');
}

app.use(express.json());
app.use(express.static('public'));
app.use('/uploads', express.static('uploads'));

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '98002448';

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

// অ্যাডমিন লগইন যাচাই
app.post('/api/admin/login', (req, res) => {
    const { password } = req.body;
    if (password && password === ADMIN_PASSWORD) {
        return res.json({ success: true, token: ADMIN_PASSWORD });
    }
    return res.status(401).json({ success: false, message: 'পাসওয়ার্ড ভুল হয়েছে!' });
});

// অ্যাডমিন API আটকে রাখার মিডলওয়্যার
function checkAdmin(req, res, next) {
    const token = req.headers['x-admin-token'];
    if (token === ADMIN_PASSWORD) {
        return next();
    }
    return res.status(401).json({ success: false, message: 'অনুমতি নেই! আগে লগইন করুন।' });
}

// ছবি সেভ করার কনফিগারেশন
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, 'uploads/');
    },
    filename: function (req, file, cb) {
        const uniqueName = Date.now() + '-' + Math.round(Math.random() * 1E9) + path.extname(file.originalname);
        cb(null, uniqueName);
    }
});

const upload = multer({
    storage: storage,
    limits: { fileSize: 10 * 1024 * 1024 }
});

// JSON ফাইল পড়া ও লেখার হেল্পার ফাংশন
function readJSON(file, fallback = []) {
    if (!fs.existsSync(file)) {
        fs.writeFileSync(file, JSON.stringify(fallback, null, 2));
    }
    try {
        const data = fs.readFileSync(file, 'utf8');
        return JSON.parse(data || JSON.stringify(fallback));
    } catch (err) {
        return fallback;
    }
}

function writeJSON(file, data) {
    fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

function getSettings() {
    const raw = readJSON('settings.json', DEFAULT_SETTINGS);
    const charge = Number(raw.deliveryCharge);
    const cats = Array.isArray(raw.categories) && raw.categories.length > 0
        ? raw.categories.map(c => String(c).trim()).filter(Boolean)
        : DEFAULT_CATEGORIES;

    return {
        deliveryCharge: Number.isFinite(charge) && charge >= 0 ? charge : 120,
        facebookUrl: typeof raw.facebookUrl === 'string' ? raw.facebookUrl.trim() : '',
        tiktokUrl: typeof raw.tiktokUrl === 'string' ? raw.tiktokUrl.trim() : '',
        logoUrl: typeof raw.logoUrl === 'string' ? raw.logoUrl.trim() : '',
        categories: Array.from(new Set(cats))
    };
}

function normalizeProduct(p) {
    const imgs = Array.isArray(p.images) && p.images.length > 0
        ? p.images
        : (p.image ? [p.image] : []);
    return {
        ...p,
        category: String(p.category || 'অন্যান্য').trim() || 'অন্যান্য',
        price: Number(p.price) || 0,
        images: imgs,
        image: imgs[0] || ''
    };
}

function generateUniqueTrackingId(existingOrders) {
    const existingSet = new Set(existingOrders.map(o => String(o.trackingId || '').toUpperCase()));
    let code = '';
    do {
        const num = Math.floor(100000 + Math.random() * 900000);
        code = `GC-${num}`;
    } while (existingSet.has(code));
    return code;
}

// --- সেটিংস, সোশ্যাল লিংক, লোগো ও ক্যাটাগরি API ---
app.get('/api/settings', (req, res) => {
    res.json(getSettings());
});

app.put('/api/settings', checkAdmin, (req, res) => {
    const current = getSettings();
    const body = req.body || {};

    let nextCharge = current.deliveryCharge;
    if (body.deliveryCharge !== undefined) {
        const parsedCharge = Number(body.deliveryCharge);
        if (!Number.isFinite(parsedCharge) || parsedCharge < 0) {
            return res.status(400).json({ success: false, message: 'সঠিক ডেলিভারি চার্জ দিন (0 বা তার বেশি)' });
        }
        nextCharge = parsedCharge;
    }

    const nextFacebook = body.facebookUrl !== undefined
        ? String(body.facebookUrl).trim()
        : current.facebookUrl;

    const nextTiktok = body.tiktokUrl !== undefined
        ? String(body.tiktokUrl).trim()
        : current.tiktokUrl;

    const nextLogoUrl = body.logoUrl !== undefined
        ? String(body.logoUrl).trim()
        : current.logoUrl;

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

    writeJSON('settings.json', updated);
    res.json({ success: true, settings: updated });
});

app.post('/api/categories', checkAdmin, (req, res) => {
    const newCat = String((req.body && req.body.name) || '').trim();
    if (!newCat) {
        return res.status(400).json({ success: false, message: 'ক্যাটাগরির নাম লিখুন!' });
    }
    const settings = getSettings();
    if (!settings.categories.includes(newCat)) {
        settings.categories.push(newCat);
        writeJSON('settings.json', settings);
    }
    res.json({ success: true, categories: settings.categories });
});

app.post('/api/logo', checkAdmin, upload.single('logo'), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ success: false, message: 'লোগোর ছবি সিলেক্ট করুন!' });
    }
    const current = getSettings();
    const updated = {
        ...current,
        logoUrl: `/uploads/${req.file.filename}`
    };
    writeJSON('settings.json', updated);
    res.json({ success: true, logoUrl: updated.logoUrl, settings: updated });
});

app.delete('/api/logo', checkAdmin, (req, res) => {
    const current = getSettings();
    const updated = {
        ...current,
        logoUrl: ''
    };
    writeJSON('settings.json', updated);
    res.json({ success: true, settings: updated });
});

// --- অ্যাড ব্যানার (800x500) API ---
app.get('/api/ads', (req, res) => {
    res.json(readJSON('ads.json', []));
});

app.post('/api/ads', checkAdmin, upload.single('image'), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ success: false, message: 'অ্যাডের ছবি আবশ্যক!' });
    }
    const ads = readJSON('ads.json', []);
    const newAd = {
        id: Date.now().toString(),
        title: String((req.body && req.body.title) || '').trim(),
        link: String((req.body && req.body.link) || '').trim(),
        image: `/uploads/${req.file.filename}`,
        createdAt: new Date().toLocaleString('bn-BD')
    };
    ads.unshift(newAd);
    writeJSON('ads.json', ads);
    res.json({ success: true, ad: newAd, ads });
});

app.delete('/api/ads/:id', checkAdmin, (req, res) => {
    const ads = readJSON('ads.json', []).filter(a => a.id !== req.params.id);
    writeJSON('ads.json', ads);
    res.json({ success: true, ads });
});

// --- প্রোডাক্ট API ---
app.get('/api/products', (req, res) => {
    const categoryFilter = String(req.query.category || '').trim();
    let products = readJSON('products.json', []).map(normalizeProduct);
    if (categoryFilter && categoryFilter !== 'সব পণ্য' && categoryFilter !== 'all') {
        products = products.filter(p => p.category === categoryFilter);
    }
    res.json(products);
});

app.post('/api/products', checkAdmin, upload.array('images', 6), (req, res) => {
    const { name, price, description, category } = req.body;
    const products = readJSON('products.json', []);

    const uploadedImages = (req.files || []).map(file => `/uploads/${file.filename}`);
    if (uploadedImages.length === 0 && req.body.image) {
        uploadedImages.push(req.body.image);
    }

    const newProduct = normalizeProduct({
        id: Date.now().toString(),
        name: (name || '').trim(),
        category: (category || 'অন্যান্য').trim() || 'অন্যান্য',
        price: Number(price) || 0,
        description: (description || '').trim(),
        images: uploadedImages,
        image: uploadedImages[0] || ''
    });

    products.unshift(newProduct);
    writeJSON('products.json', products);
    res.json({ success: true, product: newProduct });
});

app.put('/api/products/:id', checkAdmin, upload.array('images', 6), (req, res) => {
    const { id } = req.params;
    const { name, price, description, category, existingImages } = req.body;
    const products = readJSON('products.json', []);

    const index = products.findIndex(p => p.id === id);
    if (index === -1) {
        return res.status(404).json({ success: false, message: 'পণ্য পাওয়া যায়নি' });
    }

    const currentNormalized = normalizeProduct(products[index]);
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

    const newUploaded = (req.files || []).map(file => `/uploads/${file.filename}`);
    const finalImages = [...keptImages, ...newUploaded];

    products[index] = normalizeProduct({
        ...products[index],
        name: name !== undefined ? String(name).trim() : products[index].name,
        category: category !== undefined ? (String(category).trim() || 'অন্যান্য') : currentNormalized.category,
        price: price !== undefined ? Number(price) : products[index].price,
        description: description !== undefined ? String(description).trim() : products[index].description,
        images: finalImages.length > 0 ? finalImages : currentNormalized.images,
        image: (finalImages[0] || currentNormalized.image || '')
    });

    writeJSON('products.json', products);
    res.json({ success: true, product: products[index] });
});

app.delete('/api/products/:id', checkAdmin, (req, res) => {
    const { id } = req.params;
    let products = readJSON('products.json', []);
    products = products.filter(p => p.id !== id);
    writeJSON('products.json', products);
    res.json({ success: true });
});

// --- অর্ডার API ---
app.get('/api/orders', checkAdmin, (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const orders = readJSON('orders.json', []);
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
});

// কাস্টমার ফোন নম্বর বা ট্র্যাকিং ID দিয়ে নিজের অর্ডার খুঁজবে
app.get('/api/orders/customer', (req, res) => {
    const phone = String(req.query.phone || '').trim();
    const trackingId = String(req.query.trackingId || '').trim().toUpperCase();
    const orders = readJSON('orders.json', []);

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
});

// নতুন অর্ডার তৈরি
app.post('/api/orders', (req, res) => {
    const orders = readJSON('orders.json', []);
    const { deliveryCharge } = getSettings();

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

    const summaryText = items
        .map(i => `${i.name} × ${i.quantity}`)
        .join(', ');

    const trackingId = generateUniqueTrackingId(orders);

    const newOrder = {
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
        rejectReason: ''
    };

    orders.unshift(newOrder);
    writeJSON('orders.json', orders);
    res.json({ success: true, trackingId, order: newOrder });
});

// কাস্টমার নিজের Pending অর্ডার ক্যান্সেল করবে
app.post('/api/orders/:id/cancel', (req, res) => {
    const { id } = req.params;
    const phone = String(req.body.customerPhone || '').trim().replace(/\D/g, '');
    const orders = readJSON('orders.json', []);
    const index = orders.findIndex(o => o.id === id);

    if (index === -1) {
        return res.status(404).json({ success: false, message: 'অর্ডার পাওয়া যায়নি' });
    }

    const orderPhone = String(orders[index].customerPhone || '').replace(/\D/g, '');
    if (phone && orderPhone && orderPhone !== phone && !orderPhone.endsWith(phone)) {
        return res.status(403).json({ success: false, message: 'ফোন নম্বর মিলছে না!' });
    }

    if (orders[index].status !== 'Pending') {
        return res.status(400).json({
            success: false,
            message: `অর্ডারটি ইতিমধ্যে "${orders[index].status}" অবস্থায় আছে, তাই ক্যান্সেল করা যাচ্ছে না।`
        });
    }

    orders[index].status = 'Cancelled';
    writeJSON('orders.json', orders);
    res.json({ success: true, order: orders[index] });
});

// কন্ট্রোল প্যানেল থেকে অর্ডার স্ট্যাটাস ও Reject কমেন্ট আপডেট
app.patch('/api/orders/:id/status', checkAdmin, (req, res) => {
    const { id } = req.params;
    const allowedStatuses = ['Pending', 'Delivered', 'Rejected', 'Cancelled'];
    const nextStatus = String(req.body.status || '').trim();
    const rejectReason = String(req.body.rejectReason || '').trim();

    if (!allowedStatuses.includes(nextStatus)) {
        return res.status(400).json({ success: false, message: 'অবৈধ স্ট্যাটাস!' });
    }

    const orders = readJSON('orders.json', []);
    const index = orders.findIndex(o => o.id === id);
    if (index === -1) {
        return res.status(404).json({ success: false, message: 'অর্ডার পাওয়া যায়নি' });
    }

    orders[index].status = nextStatus;
    if (nextStatus === 'Rejected') {
        orders[index].rejectReason = rejectReason || 'শিপমেন্ট বা অর্ডারটি বাতিল করা হয়েছে।';
    } else {
        orders[index].rejectReason = '';
    }

    writeJSON('orders.json', orders);
    res.json({ success: true, order: orders[index] });
});

app.delete('/api/orders/:id', checkAdmin, (req, res) => {
    const orders = readJSON('orders.json', []).filter(o => o.id !== req.params.id);
    writeJSON('orders.json', orders);
    res.json({ success: true });
});

app.listen(PORT, () => {
    console.log(`Gadget Cargo BD server cholche: http://localhost:${PORT}`);
});
