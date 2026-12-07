const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const app = express();
const PORT = 3000;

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
    return res.status(401).json({ success: false, message: 'পাসওয়ার্ড ভুল হয়েছে!' });
});

// অ্যাডমিন API আটকে রাখার মিডলওয়্যার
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
const upload = multer({ storage: storage });

// JSON ফাইল পড়া ও লেখার হেল্পার ফাংশন
function readJSON(file) {
    if (!fs.existsSync(file)) {
        fs.writeFileSync(file, '[]');
    }
    const data = fs.readFileSync(file, 'utf8');
    return JSON.parse(data || '[]');
}

function writeJSON(file, data) {
    fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

// --- প্রোডাক্ট API ---
app.get('/api/products', (req, res) => {
    res.json(readJSON('products.json'));
});

app.post('/api/products', checkAdmin, upload.single('image'), (req, res) => {
    const { name, price, description } = req.body;
    const products = readJSON('products.json');

    const newProduct = {
        id: Date.now().toString(),
        name: name,
        price: Number(price),
        description: description || '',
        image: req.file ? `/uploads/${req.file.filename}` : ''
    };

    products.unshift(newProduct);
    writeJSON('products.json', products);
    res.json({ success: true, product: newProduct });
});

app.put('/api/products/:id', checkAdmin, upload.single('image'), (req, res) => {
    const { id } = req.params;
    const { name, price, description } = req.body;
    const products = readJSON('products.json');

    const index = products.findIndex(p => p.id === id);
    if (index === -1) {
        return res.status(404).json({ success: false, message: 'পণ্য পাওয়া যায়নি' });
    }

    products[index].name = name;
    products[index].price = Number(price);
    products[index].description = description || '';

    if (req.file) {
        products[index].image = `/uploads/${req.file.filename}`;
    }

    writeJSON('products.json', products);
    res.json({ success: true, product: products[index] });
});

app.delete('/api/products/:id', checkAdmin, (req, res) => {
    const { id } = req.params;
    let products = readJSON('products.json');
    products = products.filter(p => p.id !== id);
    writeJSON('products.json', products);
    res.json({ success: true });
});

// --- অর্ডার API ---
app.get('/api/orders', checkAdmin, (req, res) => {
    res.json(readJSON('orders.json'));
});

app.post('/api/orders', (req, res) => {
    const orders = readJSON('orders.json');
    const newOrder = {
        id: Date.now().toString(),
        date: new Date().toLocaleString('bn-BD'),
        ...req.body
    };
    orders.unshift(newOrder);
    writeJSON('orders.json', orders);
    res.json({ success: true });
});

app.delete('/api/orders/:id', checkAdmin, (req, res) => {
    const orders = readJSON('orders.json').filter(o => o.id !== req.params.id);
    writeJSON('orders.json', orders);
    res.json({ success: true });
});

app.listen(PORT, () => {
    console.log(`Gadget Cargo BD server cholche: http://localhost:${PORT}`);
});