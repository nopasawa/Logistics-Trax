'use strict';

document.addEventListener('DOMContentLoaded', () => {

    // --- DOM Element References ---
    const shipmentForm = document.getElementById('shipmentForm');
    const trackingNumberInput = document.getElementById('trackingNumber');
    const customerNameInput = document.getElementById('customerName');
    const productDetailsInput = document.getElementById('productDetails');
    const shipmentList = document.getElementById('shipmentList');
    const submitButton = shipmentForm.querySelector('button[type="submit"]');
    
    // Tab and View References
    const tabLinks = document.querySelectorAll('.tab-link');
    const tabContents = document.querySelectorAll('.tab-content');
    const tableViewBtn = document.getElementById('tableViewBtn');
    const cardViewBtn = document.getElementById('cardViewBtn');
    const tableContainer = document.getElementById('tableContainer');

    // Filter and Search References
    const searchInput = document.getElementById('searchInput');
    const statusFilter = document.getElementById('statusFilter');

    // Timeline Modal Element References
    const timelineModal = document.getElementById('timelineModal');
    const modalTitle = document.getElementById('modalTitle');
    const modalDetails = document.getElementById('modalDetails');
    const timelineList = document.getElementById('timelineList');
    const modalCloseBtn = document.querySelector('.modal-close-btn');

    // Proof of Delivery Modal References
    const proofModal = document.getElementById('proofModal');
    const proofModalCloseBtn = document.getElementById('proofModalCloseBtn');
    const proofModalInfo = document.getElementById('proofModalInfo');
    const cameraFeed = document.getElementById('cameraFeed');
    const photoCanvas = document.getElementById('photoCanvas');
    const snapPhotoButton = document.getElementById('snapPhotoButton');
    const signatureCanvas = document.getElementById('signatureCanvas');
    const clearSignatureBtn = document.getElementById('clearSignatureBtn');
    const proofTimestamp = document.getElementById('proofTimestamp');
    const confirmProofBtn = document.getElementById('confirmProofBtn');


    // --- Constants & State ---
    const APP_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbyV1Jo65ZHlP52cYVzNMp1FrkTno_SsPDaJ2CeRzw1n2VjGLco-eDix812NTek53bo/exec';
    const STATUS_OPTIONS = ['กำลังเตรียมจัดส่ง', 'อยู่ระหว่างขนส่ง', 'จัดส่งสำเร็จ', 'มีปัญหา'];
    let localShipmentsCache = []; 
    let searchTerm = '';
    let currentStatusFilter = 'all';
    let currentStream = null;
    let signaturePad = null;
    let pendingProofShipment = null;


    // --- UI Functions ---

    /**
     * Toggles the loading indicator in the table.
     * @param {boolean} isLoading - True to show, false to hide.
     */
    const showLoading = (isLoading) => {
        const colSpan = 5;
        if (isLoading) {
            shipmentList.innerHTML = `<tr class="no-data"><td colspan="${colSpan}" style="text-align:center;">กำลังโหลดข้อมูล...</td></tr>`;
        }
    };
    
    /**
     * Toggles the processing state of the submit button.
     * @param {boolean} isProcessing - True to disable and show processing text.
     */
    const setProcessingState = (isProcessing) => {
        submitButton.disabled = isProcessing;
        submitButton.textContent = isProcessing ? 'กำลังบันทึก...' : 'เพิ่มรายการพัสดุ';
    };

    // --- API Communication ---

    /**
     * Central function for making requests to the Google Apps Script backend.
     * @param {string} action - The action to perform (e.g., 'create', 'read').
     * @param {string} method - The HTTP method ('GET' or 'POST').
     * @param {object} [body=null] - The request payload for POST requests.
     * @returns {Promise<any>} - The JSON response from the backend.
     */
    const apiRequest = async (action, method = 'GET', body = null) => {
        const url = `${APP_SCRIPT_URL}?action=${action}`;
        try {
            const options = {
                method: method,
                redirect: 'follow',
                headers: {}
            };
            if (method === 'POST' && body) {
                options.body = JSON.stringify(body);
                options.headers["Content-Type"] = "text/plain;charset=utf-8";
            }
            const response = await fetch(url, options);
            if (!response.ok) {
                throw new Error(`Network response was not ok: ${response.statusText}`);
            }
            const result = await response.json();
            if (result.status === 'error') {
                throw new Error(result.message || 'An unknown error occurred on the server.');
            }
            return result;
        } catch (error) {
            console.error(`API Request Failed for action "${action}":`, error);
            Swal.fire({
                icon: 'error',
                title: 'เกิดข้อผิดพลาดในการเชื่อมต่อ',
                text: error.message,
            });
            throw error;
        }
    };


    // --- Rendering ---
    
    /**
     * Filters and sorts the local cache, then calls the render function.
     */
    const filterAndRenderShipments = () => {
        let filteredShipments = [...localShipmentsCache];

        // Apply status filter
        if (currentStatusFilter !== 'all') {
            filteredShipments = filteredShipments.filter(shipment => shipment.status === currentStatusFilter);
        }

        // Apply search term filter
        if (searchTerm) {
            const lowerCaseSearchTerm = searchTerm.toLowerCase();
            filteredShipments = filteredShipments.filter(shipment => 
                shipment.tracking.toString().toLowerCase().includes(lowerCaseSearchTerm) ||
                shipment.customer.toString().toLowerCase().includes(lowerCaseSearchTerm) || 
                (shipment.details && shipment.details.toLowerCase().includes(lowerCaseSearchTerm))
            );
        }
        
        const sortedShipments = filteredShipments.sort((a, b) => b.id - a.id);
        
        renderShipments(sortedShipments);
    };


    /**
     * Renders a given array of shipments into the table/card view.
     * @param {Array<object>} shipmentsToRender - The array of shipment objects to display.
     */
    const renderShipments = (shipmentsToRender) => {
        shipmentList.innerHTML = ''; 
        const colSpan = 5;
        
        if (shipmentsToRender.length === 0) {
            shipmentList.innerHTML = `<tr class="no-data"><td colspan="${colSpan}" style="text-align:center;">ไม่พบข้อมูลพัสดุที่ตรงกับเงื่อนไข</td></tr>`;
            return;
        }
        
        shipmentsToRender.forEach(shipment => {
            const tr = document.createElement('tr');
            const isCompleted = shipment.status === 'จัดส่งสำเร็จ';

            if (isCompleted) {
                tr.classList.add('completed');
            }

            const currentStatusIndex = STATUS_OPTIONS.indexOf(shipment.status);

            const optionsHtml = STATUS_OPTIONS.map((status, index) => {
                const isSelected = shipment.status === status ? 'selected' : '';
                const isDisabled = index < currentStatusIndex && status !== 'มีปัญหา' ? 'disabled' : '';
                return `<option value="${status}" ${isSelected} ${isDisabled}>${status}</option>`;
            }).join('');
            
            tr.innerHTML = `
                <td data-label="หมายเลขติดตาม"><a href="#" class="tracking-link" data-id="${shipment.id}">${shipment.tracking}</a></td>
                <td data-label="รายละเอียดสินค้า">${shipment.details || '-'}</td>
                <td data-label="ลูกค้า">${shipment.customer}</td>
                <td data-label="สถานะปัจจุบัน">
                    <select class="status-select" data-id="${shipment.id}" ${isCompleted ? 'disabled' : ''}>
                        ${optionsHtml}
                    </select>
                </td>
                <td data-label="การดำเนินการ">
                    <button class="delete-btn" data-id="${shipment.id}" ${isCompleted ? 'disabled' : ''}>ลบ</button>
                </td>
            `;
            shipmentList.appendChild(tr);
        });
    };

    // --- Event Handlers ---

    /**
     * Handles the form submission to add a new shipment.
     */
    const handleAddShipment = async (event) => {
        event.preventDefault();
        const tracking = trackingNumberInput.value.trim();
        const customer = customerNameInput.value.trim();
        const details = productDetailsInput.value.trim();
        const status = 'กำลังเตรียมจัดส่ง';

        if (!tracking || !customer) {
            Swal.fire({ icon: 'warning', title: 'ข้อมูลไม่ครบถ้วน', text: 'กรุณากรอกหมายเลขติดตามและชื่อลูกค้า' });
            return;
        }

        const isDuplicate = localShipmentsCache.some(shipment => 
            shipment.tracking.toString().toLowerCase() === tracking.toLowerCase()
        );

        if (isDuplicate) {
            Swal.fire({ icon: 'error', title: 'ข้อมูลซ้ำ', text: `หมายเลขติดตามพัสดุ "${tracking}" นี้มีอยู่ในระบบแล้ว` });
            return;
        }

        setProcessingState(true);
        Swal.fire({ title: 'กำลังเพิ่มรายการพัสดุ...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        
        const newShipmentData = { tracking, customer, status, details };
        
        try {
            const result = await apiRequest('create', 'POST', newShipmentData);
            localShipmentsCache.push(result.data);
            filterAndRenderShipments();
            shipmentForm.reset();
            trackingNumberInput.focus();
            Swal.fire({ icon: 'success', title: 'เพิ่มข้อมูลสำเร็จ!', showConfirmButton: false, timer: 1500 });
        } catch (error) {
            // Error is handled by apiRequest
        } finally {
            setProcessingState(false);
        }
    };

    /**
     * Handles clicks within the shipment table using event delegation.
     */
    const handleTableClick = (event) => {
        const target = event.target.closest('.delete-btn, .tracking-link');
        if (!target) return;

        if (target.classList.contains('delete-btn')) {
            const idToDelete = target.dataset.id;
            Swal.fire({
                title: 'คุณแน่ใจหรือไม่?',
                text: "คุณจะไม่สามารถกู้คืนข้อมูลนี้ได้!",
                icon: 'warning',
                showCancelButton: true,
                confirmButtonColor: '#d33',
                cancelButtonColor: '#3085d6',
                confirmButtonText: 'ใช่, ลบเลย!',
                cancelButtonText: 'ยกเลิก'
            }).then(async (result) => {
                if (result.isConfirmed) {
                    try {
                        await apiRequest('delete', 'POST', { id: idToDelete });
                        localShipmentsCache = localShipmentsCache.filter(s => s.id.toString() !== idToDelete);
                        filterAndRenderShipments();
                        Swal.fire('ลบแล้ว!', 'รายการของคุณถูกลบเรียบร้อยแล้ว.', 'success');
                    } catch (error) { /* Error handled in apiRequest */ }
                }
            });
        }

        if (target.classList.contains('tracking-link')) {
            event.preventDefault();
            const idToShow = target.dataset.id;
            const shipment = localShipmentsCache.find(s => s.id.toString() === idToShow);
            if(shipment) displayTimelineModal(shipment);
        }
    };

    /**
     * Handles status changes from the dropdowns in the table.
     */
    const handleStatusUpdate = async (event) => {
        if (event.target.classList.contains('status-select')) {
            const idToUpdate = event.target.dataset.id;
            const newStatus = event.target.value;
            const shipmentToUpdate = localShipmentsCache.find(s => s.id.toString() === idToUpdate);
            
            if (shipmentToUpdate && shipmentToUpdate.status !== newStatus) {
                // If status is 'จัดส่งสำเร็จ', open the proof modal instead of updating directly.
                if (newStatus === 'จัดส่งสำเร็จ') {
                    pendingProofShipment = { id: idToUpdate, status: newStatus, shipment: shipmentToUpdate };
                    openProofModal(shipmentToUpdate);
                    // Revert the dropdown temporarily until proof is confirmed
                    event.target.value = shipmentToUpdate.status;
                    return;
                }

                // For other statuses, update directly.
                Swal.fire({
                    title: 'กำลังอัปเดตสถานะ...',
                    allowOutsideClick: false,
                    didOpen: () => Swal.showLoading()
                });
                try {
                    const result = await apiRequest('update', 'POST', { id: idToUpdate, status: newStatus });
                    const index = localShipmentsCache.findIndex(s => s.id.toString() === idToUpdate);
                    if (index !== -1) {
                        localShipmentsCache[index] = result.data;
                    }
                    Swal.close();
                    filterAndRenderShipments();
                } catch(error) { 
                    event.target.value = shipmentToUpdate.status;
                }
            }
        }
    };

    // --- Modal Functions (Timeline) ---
    const displayTimelineModal = (shipment) => {
        if (!shipment) return;
        modalTitle.textContent = `ไทม์ไลน์สำหรับ: ${shipment.tracking}`;
        modalDetails.textContent = shipment.details ? `รายละเอียดสินค้า: ${shipment.details}` : '';
        modalDetails.style.display = shipment.details ? 'block' : 'none';
        timelineList.innerHTML = '';
        try {
            const history = typeof shipment.history === 'string' ? JSON.parse(shipment.history) : (shipment.history || []);
            history.slice().reverse().forEach(entry => {
                const li = document.createElement('li');
                const formattedDate = new Date(entry.timestamp).toLocaleString('th-TH', {
                    dateStyle: 'medium',
                    timeStyle: 'short'
                });
                li.innerHTML = `<strong>${entry.status}</strong><span class="timestamp">${formattedDate}</span>`;
                timelineList.appendChild(li);
            });
        } catch(e) {
            timelineList.innerHTML = '<li>ไม่สามารถแสดงประวัติได้</li>';
            console.error("Error parsing history:", e, shipment.history);
        }
        timelineModal.style.display = 'block';
    };

    const closeModal = () => {
        timelineModal.style.display = 'none';
    };

    // --- Proof of Delivery Modal Functions ---
    const openProofModal = (shipment) => {
        proofModal.style.display = 'block';
        proofModalInfo.textContent = `พัสดุหมายเลข: ${shipment.tracking} | ลูกค้า: ${shipment.customer}`;
        proofTimestamp.textContent = `เวลา: ${new Date().toLocaleString('th-TH')}`;
        startCamera();
        setupSignaturePad();
    };

    const closeProofModal = () => {
        proofModal.style.display = 'none';
        stopCamera();
        if (signaturePad) signaturePad.clear();
        photoCanvas.getContext('2d').clearRect(0, 0, photoCanvas.width, photoCanvas.height);
        cameraFeed.classList.remove('hidden');
        photoCanvas.classList.add('hidden');
        pendingProofShipment = null;
    };

    const startCamera = async () => {
        try {
            // NEW: Add constraints to request the back camera
            const constraints = {
                video: {
                    facingMode: "environment" // 'user' for front camera
                }
            };
            currentStream = await navigator.mediaDevices.getUserMedia(constraints);
            cameraFeed.srcObject = currentStream;
        } catch (err) {
            console.error("Error accessing camera: ", err);
            Swal.fire('เกิดข้อผิดพลาด', 'ไม่สามารถเข้าถึงกล้องได้ อาจไม่มีกล้องหลัง หรือไม่ได้รับอนุญาต', 'error');
        }
    };

    const stopCamera = () => {
        if (currentStream) {
            currentStream.getTracks().forEach(track => track.stop());
            currentStream = null;
        }
    };

    const snapPhoto = () => {
        const context = photoCanvas.getContext('2d');
        photoCanvas.width = cameraFeed.videoWidth;
        photoCanvas.height = cameraFeed.videoHeight;
        context.drawImage(cameraFeed, 0, 0, photoCanvas.width, photoCanvas.height);
        cameraFeed.classList.add('hidden');
        photoCanvas.classList.remove('hidden');
        stopCamera();
    };
    
    const setupSignaturePad = () => {
        const canvas = signatureCanvas;
        const context = canvas.getContext('2d');
        let drawing = false;

        function resizeCanvas() {
            const ratio = Math.max(window.devicePixelRatio || 1, 1);
            canvas.width = canvas.offsetWidth * ratio;
            canvas.height = canvas.offsetHeight * ratio;
            context.scale(ratio, ratio);
            context.strokeStyle = "#000000";
            context.lineWidth = 2;
        }
        window.addEventListener("resize", resizeCanvas);
        resizeCanvas();

        signaturePad = {
            clear: () => {
                context.clearRect(0, 0, canvas.width, canvas.height);
            },
            isEmpty: () => {
                const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
                return !data.some(channel => channel !== 0);
            },
            toDataURL: () => canvas.toDataURL('image/png')
        };
        
        function getEventPosition(event) {
            const rect = canvas.getBoundingClientRect();
            // Handle touch events
            const touch = event.touches ? event.touches[0] : null;
            const clientX = touch ? touch.clientX : event.clientX;
            const clientY = touch ? touch.clientY : event.clientY;

            return {
                x: clientX - rect.left,
                y: clientY - rect.top
            };
        }

        function startDrawing(event) {
            event.preventDefault();
            drawing = true;
            const { x, y } = getEventPosition(event);
            context.beginPath();
            context.moveTo(x, y);
        }

        function draw(event) {
            if (!drawing) return;
            event.preventDefault();
            const { x, y } = getEventPosition(event);
            context.lineTo(x, y);
            context.stroke();
        }

        function stopDrawing() {
            drawing = false;
        }

        // Mouse events
        canvas.addEventListener('mousedown', startDrawing);
        canvas.addEventListener('mousemove', draw);
        canvas.addEventListener('mouseup', stopDrawing);
        canvas.addEventListener('mouseout', stopDrawing);
        
        // Touch events
        canvas.addEventListener('touchstart', startDrawing);
        canvas.addEventListener('touchmove', draw);
        canvas.addEventListener('touchend', stopDrawing);
    };


    const handleProofSubmission = async () => {
        if (!pendingProofShipment) return;

        if (photoCanvas.classList.contains('hidden')) {
            Swal.fire('ข้อมูลไม่ครบถ้วน', 'กรุณาถ่ายรูปก่อนยืนัน', 'warning');
            return;
        }

        if (signaturePad.isEmpty()) {
            Swal.fire('ข้อมูลไม่ครบถ้วน', 'กรุณาเซ็นลายเซ็นก่อนยืนัน', 'warning');
            return;
        }

        const photoDataUrl = photoCanvas.toDataURL('image/jpeg');
        const signatureDataUrl = signaturePad.toDataURL();
        
        Swal.fire({
            title: 'กำลังอัปโหลดหลักฐาน...',
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });
        
        try {
            const { id, status } = pendingProofShipment;
            const payload = {
                id,
                status,
                photo: photoDataUrl.split(',')[1], // Send only base64 data
                signature: signatureDataUrl.split(',')[1]
            };
            const result = await apiRequest('update', 'POST', payload);
            
            const index = localShipmentsCache.findIndex(s => s.id.toString() === id);
            if (index !== -1) {
                localShipmentsCache[index] = result.data;
            }
            
            closeProofModal();
            filterAndRenderShipments();
            
            Swal.fire('สำเร็จ!', 'ยืนยันการจัดส่งและอัปโหลดหลักฐานเรียบร้อยแล้ว', 'success');

        } catch(error) {
            // Error alert is shown by apiRequest
        }
    };

    // --- Initialization ---
    const initializeApp = async () => {
        showLoading(true);
        try {
            await apiRequest('init', 'POST', {});
            const result = await apiRequest('read', 'GET');
            localShipmentsCache = result.data;
            filterAndRenderShipments();
        } catch (error) {
            const colSpan = 5;
            shipmentList.innerHTML = `<tr><td colspan="${colSpan}" style="text-align:center;">เกิดข้อผิดพลาดในการโหลดข้อมูล</td></tr>`;
        }
    };

    // --- Event Listener Setup ---
    shipmentForm.addEventListener('submit', handleAddShipment);
    shipmentList.addEventListener('click', handleTableClick);
    shipmentList.addEventListener('change', handleStatusUpdate);
    
    // Timeline Modal Listeners
    modalCloseBtn.addEventListener('click', closeModal);
    window.addEventListener('click', (event) => {
        if (event.target === timelineModal) {
            closeModal();
        }
    });

    // Proof Modal Listeners
    proofModalCloseBtn.addEventListener('click', closeProofModal);
    snapPhotoButton.addEventListener('click', snapPhoto);
    clearSignatureBtn.addEventListener('click', () => signaturePad.clear());
    confirmProofBtn.addEventListener('click', handleProofSubmission);


    // Tab Logic
    tabLinks.forEach(link => {
        link.addEventListener('click', () => {
            tabLinks.forEach(l => l.classList.remove('active'));
            tabContents.forEach(c => c.classList.remove('active'));
            link.classList.add('active');
            const targetTab = document.getElementById(link.dataset.tab);
            if (targetTab) {
                targetTab.classList.add('active');
            }
        });
    });

    // View Toggle Logic
    tableViewBtn.addEventListener('click', () => {
        tableContainer.classList.add('view-table');
        tableContainer.classList.remove('view-card');
        tableViewBtn.classList.add('active');
        cardViewBtn.classList.remove('active');
    });

    cardViewBtn.addEventListener('click', () => {
        tableContainer.classList.remove('view-table');
        tableContainer.classList.add('view-card');
        cardViewBtn.classList.add('active');
        tableViewBtn.classList.remove('active');
    });

    // Search and Filter Logic
    searchInput.addEventListener('input', (e) => {
        searchTerm = e.target.value;
        filterAndRenderShipments();
    });

    statusFilter.addEventListener('change', (e) => {
        currentStatusFilter = e.target.value;
        filterAndRenderShipments();
    });

    // --- Start Application ---
    initializeApp();
});

