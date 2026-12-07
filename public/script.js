let allProducts = [];
let selectedProduct = null;

async function loadProducts() {
    try {
        const res = await fetch('/api/products');
        allProducts = await res.json();
        renderProducts(allProducts);
    } catch (error) {
        console.log('Error:', error);
    }
}

function renderProducts(list) {
    const grid = document.getElementById('productGrid');
    const count = document.getElementById('productCount');
    count.innerText = `${list.length} টি পণ্য`;

    if (list.length === 0) {
        grid.innerHTML = '<p style="grid-column: 1/-1; text-align: center; padding: 30px; color: #64748b;">এখনো কোনো পণ্য যোগ করা হয়নি। কন্ট্রোল প্যানেল থেকে পণ্য যোগ করুন।</p>';
        return;
    }

    grid.innerHTML = list.map(item => `
        <div class="card">
            <img src="${item.image}" alt="${item.name}" class="card-img">
            <div class="card-body">
                <h3>${item.name}</h3>
                <p>${item.description || 'সেরা মানের স্মার্ট গ্যাজেট।'}</p>
                <p class="price">৳ ${item.price}</p>
                <button onclick="openOrder('${item.name.replace(/'/g, "\\'")}', ${item.price})">অর্ডার করুন</button>
            </div>
        </div>
    `).join('');
}

function searchProduct() {
    const text = document.getElementById('searchBox').value.toLowerCase();
    const filtered = allProducts.filter(p => p.name.toLowerCase().includes(text));
    renderProducts(filtered);
}

function openOrder(name, price) {
    selectedProduct = { name, price };
    document.getElementById('modalProductName').innerText = `পণ্য: ${name}`;
    document.getElementById('modalProductPrice').innerText = `দাম: ৳ ${price}`;
    document.getElementById('orderModal').style.display = 'flex';
}

function closeModal() {
    document.getElementById('orderModal').style.display = 'none';
}

function togglePaymentBox() {
    const method = document.getElementById('paymentMethod').value;
    const box = document.getElementById('mobileBankingBox');
    box.style.display = (method === 'bKash' || method === 'Nagad') ? 'block' : 'none';
}

async function confirmOrder() {
    const name = document.getElementById('custName').value.trim();
    const phone = document.getElementById('custPhone').value.trim();
    const address = document.getElementById('custAddress').value.trim();
    const paymentMethod = document.getElementById('paymentMethod').value;
    const senderNumber = document.getElementById('senderNumber').value.trim();
    const trxId = document.getElementById('trxId').value.trim();

    if (!name || !phone || !address) {
        alert('আপনার নাম, মোবাইল নম্বর এবং ঠিকানা দিন!');
        return;
    }

    if ((paymentMethod === 'bKash' || paymentMethod === 'Nagad') && (!senderNumber || !trxId)) {
        alert('বিকাশ/নগদ নম্বর এবং Transaction ID (TrxID) লিখুন!');
        return;
    }

    const orderData = {
        productName: selectedProduct.name,
        price: selectedProduct.price,
        customerName: name,
        customerPhone: phone,
        address: address,
        paymentMethod: paymentMethod,
        senderNumber: paymentMethod === 'Cash on Delivery' ? 'N/A' : senderNumber,
        trxId: paymentMethod === 'Cash on Delivery' ? 'N/A' : trxId
    };

    const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(orderData)
    });

    const result = await res.json();
    if (result.success) {
        alert(`ধন্যবাদ ${name}! আপনার অর্ডারটি সফলভাবে জমা হয়েছে।`);
        document.getElementById('custName').value = '';
        document.getElementById('custPhone').value = '';
        document.getElementById('custAddress').value = '';
        document.getElementById('senderNumber').value = '';
        document.getElementById('trxId').value = '';
        closeModal();
    }
}

loadProducts();