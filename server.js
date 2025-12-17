const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// Connect to MongoDB (or use file-based storage if MongoDB not available)
let FileModel;
try {
    // Try to connect to MongoDB
    mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/ionpoint', {
        useNewUrlParser: true,
        useUnifiedTopology: true
    }).then(() => {
        console.log('Connected to MongoDB');
    }).catch(err => {
        console.log('MongoDB connection failed, using file-based storage:', err.message);
        setupFileStorage();
    });

    // Define schema if using MongoDB
    const fileSchema = new mongoose.Schema({
        originalName: String,
        filename: String,
        path: String,
        size: Number,
        type: String,
        category: String,
        categoryName: String,
        uploadDate: { type: Date, default: Date.now }
    });

    FileModel = mongoose.model('File', fileSchema);
} catch (err) {
    console.log('Using file-based storage only');
    setupFileStorage();
}

// File storage setup (fallback if no MongoDB)
const storageDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(storageDir)) {
    fs.mkdirSync(storageDir, { recursive: true });
}

// Configure multer for file uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, storageDir);
    },
    filename: (req, file, cb) => {
        const uniqueName = Date.now() + '-' + Math.round(Math.random() * 1E9) + path.extname(file.originalname);
        cb(null, uniqueName);
    }
});

// File filter for security
const fileFilter = (req, file, cb) => {
    const allowedTypes = ['.pdf', '.docx', '.pptx', '.txt', '.jpg', '.jpeg', '.png', '.zip'];
    const ext = path.extname(file.originalname).toLowerCase();
    
    if (allowedTypes.includes(ext)) {
        cb(null, true);
    } else {
        cb(new Error('Invalid file type. Only PDF, DOCX, PPTX, TXT, JPG, PNG, ZIP are allowed.'));
    }
};

const upload = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: {
        fileSize: 500 * 1024 * 1024 // 50MB limit
    }
});

// Setup file-based storage functions
function setupFileStorage() {
    const metadataFile = path.join(storageDir, 'metadata.json');
    
    // Initialize metadata file if it doesn't exist
    if (!fs.existsSync(metadataFile)) {
        fs.writeFileSync(metadataFile, JSON.stringify([]));
    }

    FileModel = {
        // Save file metadata
        create: async (fileData) => {
            const metadata = JSON.parse(fs.readFileSync(metadataFile, 'utf8'));
            const newFile = {
                _id: Date.now().toString(),
                ...fileData,
                uploadDate: new Date().toISOString()
            };
            metadata.push(newFile);
            fs.writeFileSync(metadataFile, JSON.stringify(metadata, null, 2));
            return newFile;
        },
        
        // Get all files
        find: async () => {
            const metadata = JSON.parse(fs.readFileSync(metadataFile, 'utf8'));
            return metadata;
        },
        
        // Find file by ID
        findById: async (id) => {
            const metadata = JSON.parse(fs.readFileSync(metadataFile, 'utf8'));
            return metadata.find(file => file._id === id);
        },
        
        // Delete file
        findByIdAndDelete: async (id) => {
            const metadata = JSON.parse(fs.readFileSync(metadataFile, 'utf8'));
            const fileIndex = metadata.findIndex(file => file._id === id);
            
            if (fileIndex !== -1) {
                const file = metadata[fileIndex];
                // Remove physical file
                const filePath = path.join(storageDir, file.filename);
                if (fs.existsSync(filePath)) {
                    fs.unlinkSync(filePath);
                }
                // Remove from metadata
                metadata.splice(fileIndex, 1);
                fs.writeFileSync(metadataFile, JSON.stringify(metadata, null, 2));
                return file;
            }
            return null;
        }
    };
}

// API Routes

// Get all files
app.get('/api/files', async (req, res) => {
    try {
        const files = await FileModel.find();
        res.json(files);
    } catch (error) {
        console.error('Error fetching files:', error);
        res.status(500).json({ error: 'Failed to fetch files' });
    }
});

// Upload file
app.post('/api/upload', upload.single('file'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }

        const fileData = {
            originalName: req.file.originalname,
            filename: req.file.filename,
            path: req.file.path,
            size: req.file.size,
            type: path.extname(req.file.originalname).substring(1).toLowerCase(),
            category: req.body.category || 'uncategorized',
            categoryName: req.body.categoryName || 'Uncategorized'
        };

        const savedFile = await FileModel.create(fileData);
        
        res.json({
            message: 'File uploaded successfully',
            file: savedFile
        });
    } catch (error) {
        console.error('Upload error:', error);
        
        // Clean up uploaded file if error occurred
        if (req.file && fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
        }
        
        res.status(500).json({ 
            error: error.message || 'Failed to upload file' 
        });
    }
});

// Download file
app.get('/api/download/:filename', (req, res) => {
    const filename = req.params.filename;
    const filePath = path.join(storageDir, filename);
    
    if (fs.existsSync(filePath)) {
        res.download(filePath);
    } else {
        res.status(404).json({ error: 'File not found' });
    }
});

// Delete file
app.delete('/api/delete/:id', async (req, res) => {
    try {
        const deletedFile = await FileModel.findByIdAndDelete(req.params.id);
        
        if (!deletedFile) {
            return res.status(404).json({ error: 'File not found' });
        }
        
        res.json({ 
            message: 'File deleted successfully',
            file: deletedFile
        });
    } catch (error) {
        console.error('Delete error:', error);
        res.status(500).json({ error: 'Failed to delete file' });
    }
});

// Health check
app.get('/api/health', (req, res) => {
    res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Serve frontend
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Error handling middleware
app.use((err, req, res, next) => {
    console.error(err.stack);
    
    if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({ error: 'File size exceeds limit (50MB)' });
        }
        return res.status(400).json({ error: err.message });
    }
    
    res.status(500).json({ error: 'Something went wrong!' });
});

// Start server
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`Uploads directory: ${storageDir}`);
    console.log(`Maximum file size: 50MB`);
    console.log(`Allowed file types: PDF, DOCX, PPTX, TXT, JPG, PNG, ZIP`);
});