let currentFiles = [];
let currentPath = '';
let password = localStorage.getItem('filedrop_password') || '';

const loginForm = document.getElementById('login-form');
const loginContainer = document.getElementById('login-container');
const mainContainer = document.getElementById('main-container');
const fileList = document.getElementById('file-list');
const searchInput = document.getElementById('search');
const sharedPathLabel = document.getElementById('shared-path');
const breadcrumb = document.getElementById('breadcrumb');
const logoutBtn = document.getElementById('logout-btn');
const filterBtns = document.querySelectorAll('.filter-btn');

// Modal Elements
const videoModal = document.getElementById('video-modal');
const videoPlayer = document.getElementById('video-player');
const modalTitle = document.getElementById('modal-title');
const closeModal = document.querySelector('.close-modal');

const textModal = document.getElementById('text-modal');
const textContent = document.getElementById('text-content');
const textModalTitle = document.getElementById('text-modal-title');
const closeTextModal = document.querySelector('.close-text-modal');

const galleryModal = document.getElementById('gallery-modal');
const galleryImg = document.getElementById('gallery-img');
const galleryTitle = document.getElementById('gallery-title');
const closeGallery = document.querySelector('.close-gallery');
const prevImgBtn = document.getElementById('prev-img');
const nextImgBtn = document.getElementById('next-img');

const fileUploadInput = document.getElementById('file-upload');
const uploadStatus = document.getElementById('upload-status');
const uploadProgress = document.getElementById('upload-progress');
const statusText = document.getElementById('status-text');
const mkdirBtn = document.getElementById('mkdir-btn');
const drivesBtn = document.getElementById('drives-btn');
const qrBtn = document.getElementById('qr-btn');
const networkBtn = document.getElementById('network-btn');
const listViewBtn = document.getElementById('list-view-btn');
const gridViewBtn = document.getElementById('grid-view-btn');
const fileListContainer = document.querySelector('.file-list-container');

// Create grid container if it doesn't exist
let gridContainer = document.getElementById('grid-container');
if (!gridContainer) {
    gridContainer = document.createElement('div');
    gridContainer.id = 'grid-container';
    gridContainer.className = 'grid-view';
    fileListContainer.appendChild(gridContainer);
}

const qrModal = document.getElementById('qr-modal');
const qrImage = document.getElementById('qr-image');
const qrUrlText = document.getElementById('qr-url');
const closeQrModal = document.querySelector('.close-qr-modal');

const networkModal = document.getElementById('network-modal');
const networkDeviceList = document.getElementById('network-device-list');
const closeNetworkModal = document.querySelector('.close-network-modal');

const diskProgress = document.getElementById('disk-progress');
const diskText = document.getElementById('disk-text');

let galleryIndex = 0;
let galleryFiles = [];

// --- Initialization ---
if (password) {
    checkAuth();
}

// Service Worker Registration for PWA
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(err => console.log('SW registration failed', err));
    });
}

// --- Event Listeners ---
loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    password = document.getElementById('password').value;
    checkAuth();
});

logoutBtn.addEventListener('click', () => {
    localStorage.removeItem('filedrop_password');
    location.reload();
});

// Debounced Search for better performance
let searchTimeout;
searchInput.addEventListener('input', () => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
        renderFiles();
    }, 300);
});

filterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        filterBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        renderFiles();
    });
});

// Drag and Drop Support
['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
    document.body.addEventListener(eventName, e => {
        e.preventDefault();
        e.stopPropagation();
    }, false);
});

['dragenter', 'dragover'].forEach(eventName => {
    document.body.addEventListener(eventName, () => {
        mainContainer.classList.add('drag-active');
    }, false);
});

['dragleave', 'drop'].forEach(eventName => {
    document.body.addEventListener(eventName, () => {
        mainContainer.classList.remove('drag-active');
    }, false);
});

document.body.addEventListener('drop', e => {
    const dt = e.dataTransfer;
    const files = dt.files;
    if (files.length > 0 && !mainContainer.classList.contains('hidden')) {
        handleFileUpload(files);
    }
}, false);

async function handleFileUpload(files) {
    if (files.length === 0) return;

    const formData = new FormData();
    for (let i = 0; i < files.length; i++) {
        formData.append('files', files[i]);
    }

    uploadStatus.classList.remove('hidden');
    statusText.textContent = `Uploading ${files.length} file(s)...`;
    uploadProgress.style.width = '0%';

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/upload?path=${encodeURIComponent(currentPath)}`, true);
    xhr.setRequestHeader('Authorization', password);

    xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
            const percent = (e.loaded / e.total) * 100;
            uploadProgress.style.width = percent + '%';
            statusText.textContent = `Uploading: ${Math.round(percent)}%`;
        }
    };

    xhr.onload = () => {
        uploadStatus.classList.add('hidden');
        if (xhr.status === 200) {
            loadFiles(currentPath);
            loadInfo();
        } else {
            alert('Upload failed');
        }
    };

    xhr.send(formData);
}

closeModal.onclick = () => {
    videoModal.classList.add('hidden');
    videoPlayer.pause();
    videoPlayer.src = "";
};

closeTextModal.onclick = () => {
    textModal.classList.add('hidden');
    textContent.textContent = "";
};

closeGallery.onclick = () => {
    galleryModal.classList.add('hidden');
    galleryImg.src = "";
};

window.onclick = (event) => {
    if (event.target == videoModal) closeModal.onclick();
    if (event.target == textModal) closeTextModal.onclick();
    if (event.target == galleryModal) closeGallery.onclick();
};

// --- New Feature Listeners ---
fileUploadInput.addEventListener('change', () => {
    handleFileUpload(fileUploadInput.files);
});

qrBtn.addEventListener('click', async () => {
    const response = await fetch('/api/qr', { headers: { 'Authorization': password } });
    const data = await response.json();
    qrImage.src = data.qr;
    qrUrlText.textContent = data.url;
    qrModal.classList.remove('hidden');
});

networkBtn.addEventListener('click', () => {
    networkModal.classList.remove('hidden');
    scanNetwork();
});

closeQrModal.onclick = () => qrModal.classList.add('hidden');
closeNetworkModal.onclick = () => networkModal.classList.add('hidden');

async function scanNetwork() {
    networkDeviceList.innerHTML = '<p><i class="fas fa-spinner fa-spin"></i> Scanning local network... this may take 10-20 seconds.</p>';
    try {
        const response = await fetch('/api/network-devices', { headers: { 'Authorization': password } });
        const devices = await response.json();
        
        if (devices.length === 0) {
            networkDeviceList.innerHTML = '<p>No other devices found.</p>';
            return;
        }

        networkDeviceList.innerHTML = devices.map(device => `
            <div style="padding:10px; border-bottom:1px solid #eee; display:flex; justify-content:space-between; align-items:center">
                <div>
                    <strong>${device.name || 'Unknown Device'}</strong><br>
                    <span style="font-size:12px; color:#666">${device.ip} - ${device.mac}</span>
                </div>
                <a href="http://${device.ip}:3000" target="_blank" class="secondary-btn" style="width:auto; padding:5px 10px; font-size:12px">Try Connect</a>
            </div>
        `).join('');
    } catch (err) {
        networkDeviceList.innerHTML = '<p class="error">Failed to scan network.</p>';
    }
}

drivesBtn.addEventListener('click', () => {
    loadDrives();
});

mkdirBtn.addEventListener('click', async () => {
    const name = prompt('Folder name:');
    if (!name) return;

    const response = await fetch('/api/mkdir', {
        method: 'POST',
        headers: { 
            'Authorization': password,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ path: currentPath, name })
    });

    if (response.ok) {
        loadFiles(currentPath);
    } else {
        alert('Failed to create folder');
    }
});

prevImgBtn.onclick = () => {
    galleryIndex = (galleryIndex - 1 + galleryFiles.length) % galleryFiles.length;
    updateGallery();
};

nextImgBtn.onclick = () => {
    galleryIndex = (galleryIndex + 1) % galleryFiles.length;
    updateGallery();
};

// --- Functions ---
async function loadDrives() {
    try {
        const response = await fetch('/api/drives', {
            headers: { 'Authorization': password }
        });
        const drives = await response.json();
        
        currentFiles = drives.map(d => ({
            name: d.name,
            isDirectory: true,
            type: 'directory',
            mtime: new Date(),
            absolutePath: d.path
        }));
        
        currentPath = '';
        renderBreadcrumb('Drives');
        renderFiles();
    } catch (err) {
        console.error('Failed to load drives', err);
    }
}

async function deleteItem(name, absolutePath) {
    if (!confirm(`Are you sure you want to delete "${name}"?`)) return;

    const pathToDelete = absolutePath || (currentPath ? `${currentPath}/${name}` : name);
    const response = await fetch('/api/delete', {
        method: 'DELETE',
        headers: { 
            'Authorization': password,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ path: pathToDelete })
    });

    if (response.ok) {
        loadFiles(currentPath);
        loadInfo(currentPath);
    } else {
        alert('Failed to delete item');
    }
}

function openGallery(index) {
    galleryFiles = currentFiles.filter(f => f.type.startsWith('image/'));
    galleryIndex = index;
    galleryModal.classList.remove('hidden');
    updateGallery();
}

function updateGallery() {
    const file = galleryFiles[galleryIndex];
    const pathForApi = file.absolutePath || (currentPath ? `${currentPath}/${file.name}` : file.name);
    const downloadUrl = `/download?file=${encodeURIComponent(pathForApi)}&token=${password}`;
    
    galleryImg.src = downloadUrl;
    galleryTitle.textContent = `${file.name} (${galleryIndex + 1} / ${galleryFiles.length})`;
}

async function openTextFile(name, url) {
    try {
        textModalTitle.textContent = name;
        textContent.textContent = "Loading...";
        textModal.classList.remove('hidden');
        
        const response = await fetch(url);
        const text = await response.text();
        textContent.textContent = text;
    } catch (err) {
        textContent.textContent = "Error loading file content.";
    }
}
async function checkAuth() {
    try {
        const response = await fetch('/api/files', {
            headers: { 'Authorization': password }
        });

        if (response.ok) {
            localStorage.setItem('filedrop_password', password);
            loginContainer.classList.add('hidden');
            mainContainer.classList.remove('hidden');
            loadFiles();
        } else {
            document.getElementById('login-error').textContent = 'Invalid password';
            localStorage.removeItem('filedrop_password');
        }
    } catch (err) {
        document.getElementById('login-error').textContent = 'Server error';
    }
}

async function loadInfo(path = '') {
    try {
        const response = await fetch(`/api/info?path=${encodeURIComponent(path)}`);
        const data = await response.json();
        sharedPathLabel.textContent = `Current: ${data.folder}`;
        
        if (data.disk) {
            const used = data.disk.size - data.disk.free;
            const percent = (used / data.disk.size) * 100;
            diskProgress.style.width = percent + '%';
            diskText.textContent = `${formatSize(used)} / ${formatSize(data.disk.size)} used`;
            document.getElementById('disk-info').title = `Free: ${formatSize(data.disk.free)} of ${formatSize(data.disk.size)}`;
        } else {
            diskProgress.style.width = '0%';
            diskText.textContent = 'Disk info N/A';
        }
    } catch (err) {
        console.error('Error loading disk info:', err);
    }
}

async function loadFiles(path = '') {
    try {
        if (!path) {
            loadDrives();
            return;
        }
        const response = await fetch(`/api/files?path=${encodeURIComponent(path)}`, {
            headers: { 'Authorization': password }
        });
        
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.error || 'Failed to load files');
        }

        const data = await response.json();
        currentFiles = data.files;
        currentPath = data.currentPath;
        renderBreadcrumb(data.currentPath);
        renderFiles();
        loadInfo(data.currentPath);
    } catch (err) {
        console.error('Failed to load files', err);
        alert(err.message);
    }
}

function renderBreadcrumb(path) {
    if (path === 'Drives') {
        breadcrumb.innerHTML = `<a href="#" onclick="loadFiles('')">Home</a> <span>/</span> <strong>Drives</strong>`;
        return;
    }

    const parts = path.split(/[/\\]/).filter(p => p);
    let html = `<a href="#" onclick="loadFiles('')">Home</a>`;
    
    let cumulativePath = '';
    const isWindows = path.includes(':');

    parts.forEach((part, index) => {
        if (isWindows && index === 0) {
            cumulativePath = part + '\\';
        } else {
            cumulativePath += (cumulativePath && !cumulativePath.endsWith('\\') && !cumulativePath.endsWith('/') ? '/' : '') + part;
        }
        
        const escapedPath = cumulativePath.replace(/\\/g, '/').replace(/'/g, "\\'");
        html += `<span>/</span><a href="#" onclick="loadFiles('${escapedPath}')">${part}</a>`;
    });
    
    breadcrumb.innerHTML = html;
}

function openVideo(name, url) {
    modalTitle.textContent = name;
    videoPlayer.src = url;
    videoModal.classList.remove('hidden');
    videoPlayer.play();
}

const audioModal = document.getElementById('audio-modal');
const audioPlayer = document.getElementById('audio-player');
const audioModalTitle = document.getElementById('audio-modal-title');
const closeAudioModal = document.querySelector('.close-audio-modal');

let currentSort = { column: 'name', direction: 'asc' };

// --- Event Listeners ---
closeAudioModal.onclick = () => {
    audioModal.classList.add('hidden');
    audioPlayer.pause();
    audioPlayer.src = "";
};

window.onclick = (event) => {
    if (event.target == videoModal) closeModal.onclick();
    if (event.target == textModal) closeTextModal.onclick();
    if (event.target == galleryModal) closeGallery.onclick();
    if (event.target == audioModal) closeAudioModal.onclick();
};

async function renameItem(oldName, absolutePath) {
    const newName = prompt('Enter new name:', oldName);
    if (!newName || newName === oldName) return;

    const pathToRename = absolutePath || (currentPath ? `${currentPath}/${oldName}` : oldName);
    const response = await fetch('/api/rename', {
        method: 'POST',
        headers: { 
            'Authorization': password,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ path: pathToRename, newName })
    });

    if (response.ok) {
        loadFiles(currentPath);
    } else {
        const error = await response.json();
        alert(error.error || 'Failed to rename');
    }
}

function openAudio(name, url) {
    audioModalTitle.textContent = name;
    audioPlayer.src = url;
    audioModal.classList.remove('hidden');
    audioPlayer.play();
}

function sortFiles(column) {
    if (currentSort.column === column) {
        currentSort.direction = currentSort.direction === 'asc' ? 'desc' : 'asc';
    } else {
        currentSort.column = column;
        currentSort.direction = 'asc';
    }
    renderFiles();
}

// Add sorting headers to the table
document.querySelector('.file-table thead tr').innerHTML = `
    <th onclick="sortFiles('name')" style="cursor:pointer">Name <i class="fas fa-sort"></i></th>
    <th onclick="sortFiles('size')" style="cursor:pointer" class="hide-mobile">Size <i class="fas fa-sort"></i></th>
    <th onclick="sortFiles('mtime')" style="cursor:pointer" class="hide-mobile">Date <i class="fas fa-sort"></i></th>
    <th>Action</th>
`;

listViewBtn.addEventListener('click', () => {
    listViewBtn.classList.add('active');
    gridViewBtn.classList.remove('active');
    fileListContainer.classList.remove('is-grid');
    renderFiles();
});

gridViewBtn.addEventListener('click', () => {
    gridViewBtn.classList.add('active');
    listViewBtn.classList.remove('active');
    fileListContainer.classList.add('is-grid');
    renderFiles();
});

function renderFiles() {
    const searchTerm = searchInput.value.toLowerCase();
    const activeFilter = document.querySelector('.filter-btn.active').dataset.type;
    const isGrid = fileListContainer.classList.contains('is-grid');

    let filtered = currentFiles.filter(file => {
        const matchesSearch = file.name.toLowerCase().includes(searchTerm);
        const matchesFilter = activeFilter === 'all' || file.isDirectory || file.type.startsWith(activeFilter);
        return matchesSearch && matchesFilter;
    });

    // Sorting logic
    filtered.sort((a, b) => {
        if (a.isDirectory && !b.isDirectory) return -1;
        if (!a.isDirectory && b.isDirectory) return 1;
        
        let valA = a[currentSort.column];
        let valB = b[currentSort.column];

        if (currentSort.column === 'name') {
            valA = valA.toLowerCase();
            valB = valB.toLowerCase();
        }

        if (valA < valB) return currentSort.direction === 'asc' ? -1 : 1;
        if (valA > valB) return currentSort.direction === 'asc' ? 1 : -1;
        return 0;
    });

    const imageFiles = filtered.filter(f => f.type.startsWith('image/'));

    if (isGrid) {
        gridContainer.innerHTML = filtered.map(file => {
            const pathForApi = file.absolutePath || (currentPath ? `${currentPath}/${file.name}` : file.name);
            const downloadUrl = `/download?file=${encodeURIComponent(pathForApi)}&token=${password}`;
            const isImage = file.type.startsWith('image/');
            const isVideo = file.type.startsWith('video/');
            const isAudio = file.type.startsWith('audio/');
            const isText = file.type.startsWith('text/');
            const escapedPath = pathForApi.replace(/\\/g, '/').replace(/'/g, "\\'");

            let imgIndex = -1;
            if (isImage) imgIndex = imageFiles.indexOf(file);

            return `
                <div class="grid-item" onclick="${file.isDirectory ? `loadFiles('${escapedPath}')` : isImage ? `openGallery(${imgIndex})` : ''}">
                    ${file.isProtected ? '<i class="fas fa-lock lock-badge"></i>' : ''}
                    <div class="grid-preview-container" style="width:100%">
                        ${isImage ? 
                            `<img src="${downloadUrl}" class="grid-img-preview" loading="lazy">` : 
                            `<i class="${file.isDirectory ? 'fas fa-folder' : getIcon(file.type)} file-icon" style="${file.isDirectory ? 'color: #f1c40f' : ''}"></i>`
                        }
                    </div>
                    <div class="file-name" title="${file.name}">${file.name}</div>
                    <div class="grid-actions" onclick="event.stopPropagation()">
                        ${isVideo ? `<button onclick="openVideo('${file.name.replace(/'/g, "\\'")}', '${downloadUrl}')" class="secondary-btn action-icon-btn"><i class="fas fa-play"></i></button>` : ''}
                        ${isAudio ? `<button onclick="openAudio('${file.name.replace(/'/g, "\\'")}', '${downloadUrl}')" class="secondary-btn action-icon-btn"><i class="fas fa-headphones"></i></button>` : ''}
                        ${!file.isDirectory ? `<a href="${downloadUrl}" class="secondary-btn action-icon-btn"><i class="fas fa-download"></i></a>` : ''}
                        ${!file.isProtected ? 
                            `<button onclick="deleteItem('${file.name.replace(/'/g, "\\'")}', '${escapedPath}')" class="secondary-btn action-icon-btn delete-btn"><i class="fas fa-trash"></i></button>` : 
                            ''
                        }
                    </div>
                </div>
            `;
        }).join('');
        
        if (filtered.length === 0) {
            gridContainer.innerHTML = '<p style="grid-column: 1/-1; text-align:center; padding: 20px">No items found</p>';
        }
    } else {
        fileList.innerHTML = filtered.map(file => {
            const pathForApi = file.absolutePath || (currentPath ? `${currentPath}/${file.name}` : file.name);
            const downloadUrl = `/download?file=${encodeURIComponent(pathForApi)}&token=${password}`;
            
            if (file.isDirectory) {
                const folderDownloadUrl = `/download-folder?path=${encodeURIComponent(pathForApi)}&token=${password}`;
                const escapedPath = pathForApi.replace(/\\/g, '/').replace(/'/g, "\\'");
                return `
                    <tr>
                        <td>
                            <i class="fas fa-folder file-icon" style="color: #f1c40f"></i>
                            <a href="#" onclick="loadFiles('${escapedPath}')" style="text-decoration:none; color:inherit; font-weight:600">
                                ${file.name}
                            </a>
                        </td>
                        <td class="hide-mobile">-</td>
                        <td class="hide-mobile">${new Date(file.mtime).toLocaleDateString()}</td>
                        <td>
                            <div style="display:flex; gap:5px">
                                <button onclick="loadFiles('${escapedPath}')" class="secondary-btn action-icon-btn" title="Open Folder"><i class="fas fa-folder-open"></i></button>
                                <a href="${folderDownloadUrl}" class="secondary-btn action-icon-btn" title="Download ZIP"><i class="fas fa-file-archive"></i></a>
                                ${file.isProtected ? 
                                    `<button class="secondary-btn action-icon-btn disabled" title="Protected System Folder" disabled><i class="fas fa-lock"></i></button>` : 
                                    `<button onclick="renameItem('${file.name.replace(/'/g, "\\'")}', '${escapedPath}')" class="secondary-btn action-icon-btn" title="Rename"><i class="fas fa-edit"></i></button>
                                     <button onclick="deleteItem('${file.name.replace(/'/g, "\\'")}', '${escapedPath}')" class="secondary-btn action-icon-btn delete-btn" title="Delete"><i class="fas fa-trash"></i></button>`
                                }
                            </div>
                        </td>
                    </tr>
                `;
            }

            const isVideo = file.type.startsWith('video/');
            const isImage = file.type.startsWith('image/');
            const isAudio = file.type.startsWith('audio/');
            const isText = file.type.startsWith('text/');
            const escapedFilePath = pathForApi.replace(/\\/g, '/').replace(/'/g, "\\'");
            
            let imgIndex = -1;
            if (isImage) {
                imgIndex = imageFiles.indexOf(file);
            }

            return `
                <tr>
                    <td>
                        ${isImage ? `<img src="${downloadUrl}" class="img-preview" onclick="openGallery(${imgIndex})" loading="lazy">` : `<i class="${getIcon(file.type)} file-icon"></i>`}
                        ${file.name}
                    </td>
                    <td class="hide-mobile">${formatSize(file.size)}</td>
                    <td class="hide-mobile">${new Date(file.mtime).toLocaleDateString()}</td>
                    <td>
                        <div style="display:flex; gap:5px">
                            ${isVideo ? `<button onclick="openVideo('${file.name.replace(/'/g, "\\'")}', '${downloadUrl}')" class="secondary-btn action-icon-btn"><i class="fas fa-play"></i></button>` : ''}
                            ${isAudio ? `<button onclick="openAudio('${file.name.replace(/'/g, "\\'")}', '${downloadUrl}')" class="secondary-btn action-icon-btn"><i class="fas fa-headphones"></i></button>` : ''}
                            ${isText ? `<button onclick="openTextFile('${file.name.replace(/'/g, "\\'")}', '${downloadUrl}')" class="secondary-btn action-icon-btn"><i class="fas fa-eye"></i></button>` : ''}
                            ${isImage ? `<button onclick="openGallery(${imgIndex})" class="secondary-btn action-icon-btn"><i class="fas fa-image"></i></button>` : ''}
                            <a href="${downloadUrl}" class="download-link secondary-btn action-icon-btn"><i class="fas fa-download"></i></a>
                            ${file.isProtected ? 
                                `<button class="secondary-btn action-icon-btn disabled" title="Protected System File" disabled><i class="fas fa-lock"></i></button>` : 
                                `<button onclick="renameItem('${file.name.replace(/'/g, "\\'")}', '${escapedFilePath}')" class="secondary-btn action-icon-btn"><i class="fas fa-edit"></i></button>
                                 <button onclick="deleteItem('${file.name.replace(/'/g, "\\'")}', '${escapedFilePath}')" class="secondary-btn action-icon-btn delete-btn"><i class="fas fa-trash"></i></button>`
                            }
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        if (filtered.length === 0) {
            fileList.innerHTML = '<tr><td colspan="4" style="text-align:center">No items found</td></tr>';
        }
    }
}

function getIcon(type) {
    if (type.startsWith('video/')) return 'fas fa-file-video';
    if (type.startsWith('image/')) return 'fas fa-file-image';
    if (type.startsWith('audio/')) return 'fas fa-file-audio';
    if (type.startsWith('application/pdf')) return 'fas fa-file-pdf';
    if (type.startsWith('text/')) return 'fas fa-file-alt';
    return 'fas fa-file';
}

function formatSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}
