'use strict';

document.addEventListener('DOMContentLoaded', () => {

    // --- DOM Element References ---
    const totalShipmentsEl = document.getElementById('total-shipments');
    const inTransitShipmentsEl = document.getElementById('in-transit-shipments');
    const deliveredShipmentsEl = document.getElementById('delivered-shipments');
    const problemShipmentsEl = document.getElementById('problem-shipments');
    const tableBody = document.getElementById('dashboard-table-body');

    // --- Constants ---
    // ใช้ URL เดียวกันกับหน้าหลัก
    const APP_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbyV1Jo65ZHlP52cYVzNMp1FrkTno_SsPDaJ2CeRzw1n2VjGLco-eDix812NTek53bo/exec';

    // --- Functions ---

    /**
     * แสดงสถานะกำลังโหลดในตาราง
     */
    const showLoading = () => {
        tableBody.innerHTML = `<tr><td colspan="4" style="text-align:center;">กำลังโหลดข้อมูล...</td></tr>`;
    };

    /**
     * ดึงข้อมูลทั้งหมดจาก Google Sheet
     */
    const fetchData = async () => {
        showLoading();
        try {
            const response = await fetch(`${APP_SCRIPT_URL}?action=read`);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            const result = await response.json();

            if (result.status === 'success') {
                processAndRenderData(result.data);
            } else {
                throw new Error(result.message || 'Failed to load data');
            }
        } catch (error) {
            console.error('Error fetching data:', error);
            tableBody.innerHTML = `<tr><td colspan="4" style="text-align:center; color: red;">เกิดข้อผิดพลาดในการโหลดข้อมูล</td></tr>`;
            // Reset summary cards
            totalShipmentsEl.textContent = '0';
            inTransitShipmentsEl.textContent = '0';
            deliveredShipmentsEl.textContent = '0';
            problemShipmentsEl.textContent = '0';
        }
    };

    /**
     * ประมวลผลและแสดงข้อมูลบนหน้าเว็บ
     * @param {Array} shipments - ข้อมูลพัสดุทั้งหมด
     */
    const processAndRenderData = (shipments) => {
        // 1. Update Summary Cards
        const total = shipments.length;
        const inTransit = shipments.filter(s => s.status === 'อยู่ระหว่างขนส่ง').length;
        const delivered = shipments.filter(s => s.status === 'จัดส่งสำเร็จ').length;
        const problem = shipments.filter(s => s.status === 'มีปัญหา').length;

        totalShipmentsEl.textContent = total;
        inTransitShipmentsEl.textContent = inTransit;
        deliveredShipmentsEl.textContent = delivered;
        problemShipmentsEl.textContent = problem;

        // 2. Render Data Table
        tableBody.innerHTML = ''; // Clear loading state

        if (shipments.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="4" style="text-align:center;">ไม่พบข้อมูลพัสดุ</td></tr>`;
            return;
        }
        
        // เรียงข้อมูลตาม ID ล่าสุด (ใหม่สุด) มาก่อน
        shipments.sort((a, b) => b.id - a.id);

        shipments.forEach(shipment => {
            const tr = document.createElement('tr');

            // Find last update timestamp from history
            let lastUpdated = 'N/A';
            try {
                const history = typeof shipment.history === 'string' ? JSON.parse(shipment.history) : (shipment.history || []);
                if (history.length > 0) {
                    const lastEntry = history[history.length - 1];
                    lastUpdated = new Date(lastEntry.timestamp).toLocaleString('th-TH', {
                        dateStyle: 'short',
                        timeStyle: 'short'
                    });
                }
            } catch(e) { /* ignore parse error for old data */ }


            tr.innerHTML = `
                <td>${shipment.tracking}</td>
                <td>${shipment.customer}</td>
                <td>${shipment.status}</td>
                <td>${lastUpdated}</td>
            `;
            tableBody.appendChild(tr);
        });
    };

    // --- Initial Load ---
    fetchData();
});
