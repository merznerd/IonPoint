// Configuration
const API_URL = 'http://localhost:3000/api';
const MAX_FILE_SIZE_MB = 500;
const TOPICS = [
    { id: 'matter', name: 'Matter', description: 'States of matter, physical and chemical properties, and changes.', icon: 'atom' },
    { id: 'gases', name: 'Gases', description: 'Gas laws, behavior of gases, and real-life applications.', icon: 'wind' },
    { id: 'solutions', name: 'Aqueous Solutions', description: 'Solutions in water, solubility, concentration, and reactions.', icon: 'tint' },
    { id: 'measurements', name: 'Matter and Measurements', description: 'Scientific measurements, units, significant figures, and conversions.', icon: 'ruler-combined' },
    { id: 'atomic', name: 'Atoms, Ion and Molecules', description: 'Atomic structure, ions, molecules, and chemical formulas.', icon: 'flask' },
    { id: 'intro', name: 'Chemistry Introduction', description: 'Introduction to chemistry, its branches, and importance in everyday life.', icon: 'book' },
];
const ALLOWED_TYPES = ['pdf', 'docx', 'pptx', 'txt', 'jpg', 'jpeg', 'png', 'zip'];

let currentFileUpload = null;
let currentDeleteId = null;
let filesCache = [];

// Initialize the app
document.addEventListener('DOMContentLoaded', async () => {
    populateTopics();
    populateFiltersAndSelects();
    await refreshFileList();
    setupEventListeners();
});

// Setup all event listeners
function setupEventListeners() {
    // Drag and drop
    const dropArea = document.getElementById('drop-area');
    const fileInput = document.getElementById('file-input');
    
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
        dropArea.addEventListener(eventName, e => { e.preventDefault(); e.stopPropagation(); }, false);
    });

    ['dragenter', 'dragover'].forEach(eventName => {
        dropArea.addEventListener(eventName, () => dropArea.classList.add('highlight'), false);
    });

    ['dragleave', 'drop'].forEach(eventName => {
        dropArea.addEventListener(eventName, () => dropArea.classList.remove('highlight'), false);
    });

    dropArea.addEventListener('drop', (e) => handleFileSelection(e.dataTransfer.files), false);
    dropArea.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => handleFileSelection(e.target.files));

    // Search and filter
    document.getElementById('file-search').addEventListener('input', filterFiles);
    document.getElementById('file-type-filter').addEventListener('change', filterFiles);
    document.getElementById('file-category-filter').addEventListener('change', filterFiles);

    // Navigation
    document.querySelectorAll('nav a').forEach(link => {
        link.addEventListener('click', function(e) {
            const href = this.getAttribute('href');
            if (href.startsWith('#')) {
                e.preventDefault();
                document.querySelector(href).scrollIntoView({ behavior: 'smooth' });
                document.querySelectorAll('nav a').forEach(a => a.classList.remove('active'));
                this.classList.add('active');
            }
        });
    });

    // Back to top button
    window.addEventListener('scroll', () => {
        const backToTop = document.getElementById('back-to-top');
        backToTop.style.display = window.scrollY > 500 ? 'flex' : 'none';
    });

    // Intersection observer for active nav
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            const navLink = document.querySelector(`.nav-link[href="#${entry.target.id}"]`);
            if (navLink) {
                navLink.classList.remove('active');
                if (entry.isIntersecting) {
                    navLink.classList.add('active');
                }
            }
        });
    }, { threshold: 0.5, rootMargin: "-50% 0px -50% 0px" });

    document.querySelectorAll('.section').forEach(section => {
        observer.observe(section);
    });
}

// Populate topics grid
function populateTopics() {
    const grid = document.getElementById('topics-grid');
    grid.innerHTML = '';
    TOPICS.forEach(topic => {
        const card = document.createElement('div');
        card.className = 'topic-card';
        card.innerHTML = `
            <h3><i class="fas fa-${topic.icon}" style="color: var(--accent-cyan);"></i> ${topic.name}</h3>
            <p>${topic.description}</p>
            <a href="#all-files-section" onclick="filterByCategory('${topic.id}', event)">Browse Files <i class="fas fa-arrow-right"></i></a>
        `;
        grid.appendChild(card);
    });
}

// Populate dropdowns
function populateFiltersAndSelects() {
    const topicSelect = document.getElementById('upload-category');
    const categoryFilter = document.getElementById('file-category-filter');
    const typeFilter = document.getElementById('file-type-filter');

    const categoryOptions = TOPICS.map(t => `<option value="${t.id}">${t.name}</option>`).join('');
    topicSelect.innerHTML = categoryOptions;
    categoryFilter.innerHTML = `<option value="">Filter by Category</option>` + categoryOptions;
    
    const typeOptions = ALLOWED_TYPES.map(t => `<option value="${t}">${t.toUpperCase()}</option>`).join('');
    typeFilter.innerHTML = `<option value="">Filter by Type</option>` + typeOptions;
}

// Handle file selection
function handleFileSelection(files) {
    if (!files || files.length === 0) return;
    
    const file = files[0];
    const fileSizeMB = file.size / 1024 / 1024;
    const fileExt = file.name.split('.').pop().toLowerCase();

    // Validation
    if (fileSizeMB > MAX_FILE_SIZE_MB) {
        showStatus(`File size (${fileSizeMB.toFixed(2)} MB) exceeds limit of ${MAX_FILE_SIZE_MB} MB.`, 'danger');
        return;
    }

    if (!ALLOWED_TYPES.includes(fileExt)) {
        showStatus(`File type .${fileExt} not allowed. Supported: ${ALLOWED_TYPES.join(', ')}.`, 'danger');
        return;
    }

    currentFileUpload = file;
    document.getElementById('file-metadata-form').classList.remove('hide');
    document.getElementById('upload-progress-container').style.display = 'none';
    
    showStatus(`Ready to upload: <strong>${file.name}</strong> (${fileExt.toUpperCase()}, ${fileSizeMB.toFixed(2)} MB)`, 'success');
    document.getElementById('upload-section').scrollIntoView({ behavior: 'smooth' });
}

// Upload file to server
async function uploadFile() {
    if (!currentFileUpload) {
        showStatus('No file selected.', 'warning');
        return;
    }

    const file = currentFileUpload;
    const category = document.getElementById('upload-category').value;
    const categoryName = TOPICS.find(t => t.id === category)?.name || 'Uncategorized';

    if (!category) {
        showStatus('Please select a category.', 'danger');
        return;
    }

    const formData = new FormData();
    formData.append('file', file);
    formData.append('category', category);
    formData.append('categoryName', categoryName);

    const progressBar = document.getElementById('upload-progress-bar');
    const progressContainer = document.getElementById('upload-progress-container');
    
    progressContainer.style.display = 'block';
    progressBar.style.width = '0%';
    showStatus(`Uploading <strong>${file.name}</strong>...`, 'accent-blue');

    try {
        const response = await fetch(`${API_URL}/upload`, {
            method: 'POST',
            body: formData
        });

        if (!response.ok) {
            throw new Error(`Upload failed: ${response.statusText}`);
        }

        const data = await response.json();
        
        // Simulate progress
        for (let i = 0; i <= 100; i += 10) {
            progressBar.style.width = `${i}%`;
            await new Promise(r => setTimeout(r, 100));
        }

        showStatus(`<i class="fas fa-check-circle"></i> Successfully uploaded: <strong>${file.name}</strong>`, 'success');
        
        // Reset form
        currentFileUpload = null;
        document.getElementById('file-metadata-form').classList.add('hide');
        document.getElementById('file-input').value = '';
        
        // Refresh file list
        await refreshFileList();
        
        // Hide progress bar after delay
        setTimeout(() => {
            progressContainer.style.display = 'none';
            progressBar.style.width = '0%';
        }, 1000);

    } catch (error) {
        console.error('Upload error:', error);
        showStatus(`Upload failed: ${error.message}`, 'danger');
        progressBar.style.width = '0%';
    }
}

// Get all files from server
async function refreshFileList() {
    try {
        const response = await fetch(`${API_URL}/files`);
        if (!response.ok) throw new Error('Failed to fetch files');
        
        filesCache = await response.json();
        renderFilesList(filesCache);
    } catch (error) {
        console.error('Error fetching files:', error);
        showStatus('Failed to load files. Please try again.', 'danger');
    }
}

// Render files in table
function renderFilesList(files) {
    const tbody = document.getElementById('files-list');
    const noFilesMsg = document.getElementById('no-files-message');
    
    if (!files || files.length === 0) {
        tbody.innerHTML = '';
        noFilesMsg.classList.remove('hide');
        return;
    }
    
    noFilesMsg.classList.add('hide');
    
    // Sort by date (newest first)
    const sortedFiles = [...files].sort((a, b) => 
        new Date(b.uploadDate) - new Date(a.uploadDate)
    );
    
    tbody.innerHTML = sortedFiles.map(file => {
        const date = new Date(file.uploadDate).toLocaleDateString();
        const icon = getFileIcon(file.type);
        const downloadUrl = `${API_URL}/download/${file.filename}`;
        
        return `
            <tr>
                <td style="color:var(--text-light);">${icon} ${file.originalName}</td>
                <td class="text-muted">${file.categoryName || 'Uncategorized'}</td>
                <td style="font-weight:600; color:var(--accent-cyan);">${file.type.toUpperCase()}</td>
                <td class="text-muted">${date}</td>
                <td>
                    <button class="file-action-btn download" onclick="downloadFile('${downloadUrl}', '${file.originalName}')">
                        <i class="fas fa-download"></i> Download
                    </button>
                    <button class="file-action-btn delete" onclick="confirmDelete('${file._id}')">
                        <i class="fas fa-trash"></i> Delete
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

// Filter files based on search/filters
function filterFiles() {
    const search = document.getElementById('file-search').value.toLowerCase();
    const typeFilter = document.getElementById('file-type-filter').value;
    const categoryFilter = document.getElementById('file-category-filter').value;

    const filtered = filesCache.filter(file => {
        const matchesSearch = 
            file.originalName.toLowerCase().includes(search) ||
            (file.categoryName && file.categoryName.toLowerCase().includes(search));
        const matchesType = !typeFilter || file.type === typeFilter;
        const matchesCategory = !categoryFilter || file.category === categoryFilter;
        
        return matchesSearch && matchesType && matchesCategory;
    });

    renderFilesList(filtered);
}

// Filter by category
function filterByCategory(categoryId, event) {
    event.preventDefault();
    document.getElementById('file-category-filter').value = categoryId;
    filterFiles();
    document.getElementById('all-files-section').scrollIntoView({ behavior: 'smooth' });
}

// Download file
function downloadFile(url, filename) {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showStatus(`Downloading: <strong>${filename}</strong>`, 'success');
}

// Confirm delete
function confirmDelete(fileId) {
    currentDeleteId = fileId;
    const modal = document.getElementById('delete-confirm-modal');
    modal.classList.add('active');
    
    document.getElementById('confirm-delete-btn').onclick = async () => {
        modal.classList.remove('active');
        await deleteFile();
    };
}

// Delete file from server
async function deleteFile() {
    if (!currentDeleteId) return;
    
    try {
        const response = await fetch(`${API_URL}/delete/${currentDeleteId}`, {
            method: 'DELETE'
        });
        
        if (!response.ok) throw new Error('Delete failed');
        
        showStatus('File deleted successfully!', 'success');
        await refreshFileList();
        currentDeleteId = null;
        
    } catch (error) {
        console.error('Delete error:', error);
        showStatus('Failed to delete file.', 'danger');
    }
}

// Show status message
function showStatus(message, type = 'info') {
    const statusElement = document.getElementById('upload-status');
    const colors = {
        'success': 'var(--success)',
        'danger': 'var(--danger)',
        'warning': 'var(--warning)',
        'info': 'var(--accent-blue)',
        'accent-blue': 'var(--accent-blue)'
    };
    
    statusElement.innerHTML = `<p>${message}</p>`;
    statusElement.style.color = colors[type] || 'var(--text-light)';
    statusElement.style.border = `2px solid ${colors[type] || 'var(--accent-blue)'}`;
    
    // Clear after 5 seconds
    setTimeout(() => {
        statusElement.innerHTML = '';
        statusElement.style.border = 'none';
    }, 5000);
}

// Get file icon based on type
function getFileIcon(fileType) {
    const type = fileType.toLowerCase();
    if (type === 'pdf') return '<i class="far fa-file-pdf"></i>';
    if (type === 'docx') return '<i class="far fa-file-word"></i>';
    if (type === 'pptx') return '<i class="far fa-file-powerpoint"></i>';
    if (type === 'txt') return '<i class="far fa-file-alt"></i>';
    if (['jpg', 'jpeg', 'png'].includes(type)) return '<i class="far fa-file-image"></i>';
    if (type === 'zip') return '<i class="far fa-file-archive"></i>';
    return '<i class="far fa-file"></i>';
}

// Close modal
function closeModal(modalId) {
    document.getElementById(modalId).classList.remove('active');
}

// Transition from welcome to main app
function transitionToMainApp() {
    const welcome = document.getElementById('welcome-screen');
    const mainApp = document.getElementById('main-app');
    
    welcome.style.opacity = '0';
    welcome.style.visibility = 'hidden';
    
    mainApp.style.opacity = '1';
    mainApp.style.visibility = 'visible';
}