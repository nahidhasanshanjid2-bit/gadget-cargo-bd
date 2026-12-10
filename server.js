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
    limits: { fileSize: 10 * 1024 * 1024 } // সর্বোচ্চ ১০ MB প্রতি ছবি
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
    const settings = readJSON('settings.json', { deliveryCharge: 120 });
    const charge = Number(settings.deliveryCharge);
    return {
        deliveryCharge: Number.isFinite(charge) && charge >= 0 ? charge : 120
    };
}

function normalizeProduct(p) {
    const imgs = Array.isArray(p.images) && p.images.length > 0
        ? p.images
        : (p.image ? [p.image] : []);
    return {
        ...p,
        price: Number(p.price) || 0,
        images: imgs,
        image: imgs[0] || ''
    };
}

// --- সেটিংস / ডেলিভারি চার্জ API ---
app.get('/api/settings', (req, res) => {
    res.json(getSettings());
});

app.put('/api/settings', checkAdmin, (req, res) => {
    const rawCharge = Number(req.body.deliveryCharge);
    if (!Number.isFinite(rawCharge) || rawCharge < 0) {
        return res.status(400).json({ success: false, message: 'সঠিক ডেলিভারি চার্জ দিন (0 বা তার বেশি)' });
    }
    const updated = { deliveryCharge: rawCharge };
    writeJSON('settings.json', updated);
    res.json({ success: true, settings: updated });
});

// --- প্রোডাক্ট API ---
app.get('/api/products', (req, res) => {
    const products = readJSON('products.json', []).map(normalizeProduct);
    res.json(products);
});

app.post('/api/products', checkAdmin, upload.array('images', 6), (req, res) => {
    const { name, price, description } = req.body;
    const products = readJSON('products.json', []);

    const uploadedImages = (req.files || []).map(file => `/uploads/${file.filename}`);
    if (uploadedImages.length === 0 && req.body.image) {
        uploadedImages.push(req.body.image);
    }

    const newProduct = normalizeProduct({
        id: Date.now().toString(),
        name: (name || '').trim(),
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
    const { name, price, description, existingImages } = req.body;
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
    res.json(readJSON('orders.json', []));
});

// কাস্টমার নিজের ফোন নম্বর দিয়ে অর্ডার ট্র্যাক করবে
app.get('/api/orders/customer', (req, res) => {
    const phone = String(req.query.phone || '').trim();
    if (!phone) {
        return res.json([]);
    }
    const cleanTarget = phone.replace(/\D/g, '');
    const orders = readJSON('orders.json', []);
    const matched = orders.filter(o => {
        const cleanOrderPhone = String(o.customerPhone || '').replace(/\D/g, '');
        return cleanOrderPhone === cleanTarget || cleanOrderPhone.endsWith(cleanTarget);
    });
    res.json(matched);
});

// নতুন অর্ডার তৈরি (সিঙ্গেল বা কার্ট—উভয় সাপোর্টসহ)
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

    const newOrder = {
        id: Date.now().toString(),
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
        price: totalAmount, // পুরোনো ডিসপ্লের সাথে সামঞ্জস্য রাখার জন্য
        status: 'Pending' // Pending | Delivered | Rejected | Cancelled
    };

    orders.unshift(newOrder);
    writeJSON('orders.json', orders);
    res.json({ success: true, order: newOrder });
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

// কন্ট্রোল প্যানেল থেকে অর্ডার স্ট্যাটাস আপডেট (Delivered / Rejected / Pending)
app.patch('/api/orders/:id/status', checkAdmin, (req, res) => {
    const { id } = req.params;
    const allowedStatuses = ['Pending', 'Delivered', 'Rejected', 'Cancelled'];
    const nextStatus = String(req.body.status || '').trim();

    if (!allowedStatuses.includes(nextStatus)) {
        return res.status(400).json({ success: false, message: 'অবৈধ স্ট্যাটাস!' });
    }

    const orders = readJSON('orders.json', []);
    const index = orders.findIndex(o => o.id === id);
    if (index === -1) {
        return res.status(404).json({ success: false, message: 'অর্ডার পাওয়া যায়নি' });
    }

    orders[index].status = nextStatus;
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
