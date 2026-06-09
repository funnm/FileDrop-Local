const express = require('express');
const path = require('path');
const fs = require('fs');
const os = require('os');
const mime = require('mime-types');
const QRCode = require('qrcode');
const multer = require('multer');
const checkDiskSpace = require('check-disk-space').default;
const compression = require('compression');
const archiver = require('archiver');
const { exec } = require('child_process');
const find = require('local-devices');

const app = express();
const PORT = process.env.PORT || 3000;

// --- OPTIMIZATIONS ---
app.use(compression()); // Compress all responses
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    next();
});

// --- CONFIGURATION ---
// Default shared folder: 'Shared' in the current directory, or you can specify an absolute path.
const SHARED_DIR = path.join(os.homedir(), 'Desktop', 'VideosCompartidos');
const PASSWORD = 'paul123'; // Updated password

// Ensure shared directory exists
if (!fs.existsSync(SHARED_DIR)) {
    fs.mkdirSync(SHARED_DIR, { recursive: true });
}

app.use(express.json());
app.use(express.static('public'));

// Basic Auth Middleware
const authMiddleware = (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader === PASSWORD) {
        next();
    } else {
        res.status(401).json({ error: 'Unauthorized' });
    }
};

// --- MULTER CONFIG ---
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const requestedPath = req.query.path || '';
        const targetDir = resolvePath(requestedPath);
        if (!fs.existsSync(targetDir)) {
            try {
                fs.mkdirSync(targetDir, { recursive: true });
            } catch (err) {
                return cb(err);
            }
        }
        cb(null, targetDir);
    },
    filename: (req, file, cb) => {
        const requestedPath = req.query.path || '';
        const targetDir = resolvePath(requestedPath);
        const dest = path.join(targetDir, file.originalname);
        if (fs.existsSync(dest)) {
            const ext = path.extname(file.originalname);
            const name = path.basename(file.originalname, ext);
            cb(null, `${name}-${Date.now()}${ext}`);
        } else {
            cb(null, file.originalname);
        }
    }
});
const upload = multer({ storage: storage });

// API: Get shared folder info
app.get('/api/info', async (req, res) => {
    try {
        const requestedPath = req.query.path || SHARED_DIR;
        const targetDir = resolvePath(requestedPath);
        
        // check-disk-space fails on Windows for UNC paths (like WSL)
        if (os.platform() === 'win32' && (targetDir.startsWith('\\\\') || targetDir.startsWith('//'))) {
            return res.json({ folder: targetDir, disk: null });
        }

        const diskSpace = await checkDiskSpace(targetDir);
        res.json({ 
            folder: targetDir,
            disk: {
                free: diskSpace.free,
                size: diskSpace.size
            }
        });
    } catch (err) {
        // Only log if it's not a known limitation
        if (!err.message.includes('InvalidPathError')) {
            console.error('Disk space error:', err);
        }
        res.json({ folder: resolvePath(req.query.path), disk: null });
    }
});

// Helper: Resolve Path (Absolute or Relative to SHARED_DIR)
const resolvePath = (p) => {
    if (!p) return SHARED_DIR;
    // On Windows, handle drive letters and UNC paths
    if (os.platform() === 'win32') {
        // Convert forward slashes to backslashes for consistency
        const normalized = p.replace(/\//g, '\\');
        if (/^[a-zA-Z]:$/.test(normalized)) return normalized + '\\';
        if (/^[a-zA-Z]:\\/.test(normalized)) return normalized;
        if (normalized.startsWith('\\\\')) return normalized;
    }
    if (path.isAbsolute(p)) return p;
    return path.join(SHARED_DIR, p);
};

// Helper: Check if a path is a system or protected file
const isProtected = (p) => {
    const normalized = path.normalize(p).toLowerCase();
    
    // Windows critical paths
    const protectedPrefixes = [
        'c:\\windows',
        'c:\\program files',
        'c:\\program files (x86)',
        'c:\\programdata',
        'c:\\$recycle.bin',
        'c:\\system volume information',
        'c:\\boot',
        'c:\\recovery'
    ];

    // Protect the application directory itself
    const appDir = __dirname.toLowerCase();
    if (normalized.startsWith(appDir)) return true;

    // Check if it's a critical system folder by prefix
    if (os.platform() === 'win32') {
        if (protectedPrefixes.some(pref => normalized.startsWith(pref))) return true;
        
        // Hide/Protect hidden files starting with $ or common system files in root
        const basename = path.basename(normalized);
        if (basename.startsWith('$') || 
            ['pagefile.sys', 'hiberfil.sys', 'dumpstack.log.tmp', 'ntuser.dat', 'ntldr'].includes(basename)) {
            return true;
        }
    }

    return false;
};

// API: Get drives (Windows includes WSL, Linux returns mount points)
app.get('/api/drives', authMiddleware, async (req, res) => {
    if (os.platform() === 'win32') {
        const driveList = [];
        
        // Logical Drives
        exec('wmic logicaldisk get name', (err, stdout) => {
            if (!err) {
                const drives = stdout.split('\n')
                    .map(line => line.trim())
                    .filter(line => /^[a-zA-Z]:/.test(line));
                drives.forEach(d => driveList.push({ name: d, path: d + path.sep }));
            }

            // WSL Distributions
            exec('wsl --list --quiet', (wslErr, wslStdout) => {
                if (!wslErr && wslStdout) {
                    // WSL output is often UTF-16 with null bytes when captured
                    const cleanStdout = wslStdout.replace(/\0/g, '');
                    const distros = cleanStdout.split('\n')
                        .map(line => line.trim())
                        .filter(line => line && !line.includes(' '));
                    
                    distros.forEach(distro => {
                        // Use both common WSL network paths
                        driveList.push({ 
                            name: `Linux (${distro})`, 
                            path: `\\\\wsl.localhost\\${distro}\\` 
                        });
                    });
                }
                res.json(driveList);
            });
        });
    } else {
        // For Linux/Unix, show Root and maybe /media or /mnt
        const points = [
            { name: 'Root (/)', path: '/' },
            { name: 'Home', path: os.homedir() }
        ];
        
        if (fs.existsSync('/media')) {
            try {
                const media = fs.readdirSync('/media');
                media.forEach(m => {
                    const p = path.join('/media', m);
                    if (fs.statSync(p).isDirectory()) points.push({ name: `Media: ${m}`, path: p });
                });
            } catch (e) {}
        }
        
        if (fs.existsSync('/mnt')) {
            try {
                const mnt = fs.readdirSync('/mnt');
                mnt.forEach(m => {
                    const p = path.join('/mnt', m);
                    if (fs.statSync(p).isDirectory()) points.push({ name: `Mount: ${m}`, path: p });
                });
            } catch (e) {}
        }
        
        res.json(points);
    }
});

// API: List files and directories
app.get('/api/files', authMiddleware, (req, res) => {
    const requestedPath = req.query.path || '';
    const targetDir = resolvePath(requestedPath);

    if (!fs.existsSync(targetDir)) {
        return res.status(404).json({ error: 'Directory not found' });
    }

    fs.readdir(targetDir, { withFileTypes: true }, (err, files) => {
        if (err) {
            return res.status(500).json({ error: 'Unable to scan directory: ' + err.message });
        }

        const list = [];
        files.forEach(file => {
            try {
                const filePath = path.join(targetDir, file.name);
                const stats = fs.statSync(filePath);
                const isDirectory = file.isDirectory();
                
                list.push({
                    name: file.name,
                    size: isDirectory ? 0 : stats.size,
                    type: isDirectory ? 'directory' : (mime.lookup(file.name) || 'application/octet-stream'),
                    mtime: stats.mtime,
                    isDirectory: isDirectory,
                    absolutePath: filePath,
                    isProtected: isProtected(filePath)
                });
            } catch (e) {
                // Skip files that can't be accessed (e.g. system files)
                // console.warn(`Skipping ${file.name}: ${e.message}`);
            }
        });

        res.json({
            currentPath: targetDir,
            files: list
        });
    });
});

// API: Download file
app.get('/download', (req, res) => {
    const { token, file: requestedPath } = req.query;
    
    if (token !== PASSWORD) {
        return res.status(401).send('Unauthorized');
    }

    if (!requestedPath) {
        return res.status(400).send('File parameter is required');
    }
    
    const filePath = resolvePath(requestedPath);

    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        res.download(filePath);
    } else {
        res.status(404).send('File not found');
    }
});

// API: Download folder as ZIP
app.get('/download-folder', (req, res) => {
    const { token, path: requestedPath } = req.query;

    if (token !== PASSWORD) {
        return res.status(401).send('Unauthorized');
    }

    if (!requestedPath) {
        return res.status(400).send('Path parameter is required');
    }

    const folderPath = resolvePath(requestedPath);

    if (!fs.existsSync(folderPath) || !fs.statSync(folderPath).isDirectory()) {
        return res.status(404).send('Folder not found');
    }

    const folderName = path.basename(folderPath) || 'shared_folder';
    
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${folderName}.zip"`);

    const archive = new archiver.ZipArchive({
        zlib: { level: 9 } // Sets the compression level.
    });

    archive.on('error', (err) => {
        res.status(500).send({ error: err.message });
    });

    // Pipe archive data to the response
    archive.pipe(res);

    // Append files from a sub-directory, putting its contents at the root of archive
    archive.directory(folderPath, false);

    // Finalize the archive (i.e. we are done appending files but streams have to finish yet)
    archive.finalize();
});

// API: Upload files
app.post('/api/upload', authMiddleware, upload.array('files'), (req, res) => {
    res.json({ success: true, files: req.files });
});

// API: Create Directory
app.post('/api/mkdir', authMiddleware, (req, res) => {
    const { path: requestedPath, name } = req.body;
    const targetDir = path.join(resolvePath(requestedPath), name);

    if (fs.existsSync(targetDir)) {
        return res.status(400).json({ error: 'Directory already exists' });
    }

    fs.mkdirSync(targetDir, { recursive: true });
    res.json({ success: true });
});

// API: Delete File or Directory
app.delete('/api/delete', authMiddleware, (req, res) => {
    const { path: requestedPath } = req.body;
    const targetPath = resolvePath(requestedPath);

    if (isProtected(targetPath)) {
        return res.status(403).json({ error: 'Deletion of system or protected files is restricted for security.' });
    }

    if (!fs.existsSync(targetPath)) {
        return res.status(404).json({ error: 'Not found' });
    }

    try {
        const stats = fs.statSync(targetPath);
        if (stats.isDirectory()) {
            fs.rmSync(targetPath, { recursive: true, force: true });
        } else {
            fs.unlinkSync(targetPath);
        }
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: 'Failed to delete: ' + err.message });
    }
});

// API: Rename File or Directory
app.post('/api/rename', authMiddleware, (req, res) => {
    const { path: requestedPath, newName } = req.body;
    const oldPath = resolvePath(requestedPath);
    const directory = path.dirname(oldPath);
    const newPath = path.join(directory, newName);

    if (isProtected(oldPath)) {
        return res.status(403).json({ error: 'Modifying system or protected files is restricted.' });
    }

    if (!fs.existsSync(oldPath)) {
        return res.status(404).json({ error: 'Not found' });
    }

    if (fs.existsSync(newPath)) {
        return res.status(400).json({ error: 'A file with this name already exists' });
    }

    fs.renameSync(oldPath, newPath);
    res.json({ success: true });
});

// API: Get QR Code for access
app.get('/api/qr', authMiddleware, async (req, res) => {
    try {
        const url = await QRCode.toDataURL(localURL);
        res.json({ qr: url, url: localURL });
    } catch (err) {
        res.status(500).json({ error: 'Failed to generate QR' });
    }
});

// API: Scan local network for devices
app.get('/api/network-devices', authMiddleware, async (req, res) => {
    try {
        const devices = await find();
        res.json(devices);
    } catch (err) {
        res.status(500).json({ error: 'Failed to scan network' });
    }
});

// Helper: Get Local IP
function getLocalIP() {
    const interfaces = os.networkInterfaces();
    for (const devName in interfaces) {
        const iface = interfaces[devName];
        for (let i = 0; i < iface.length; i++) {
            const alias = iface[i];
            if (alias.family === 'IPv4' && alias.address !== '127.0.0.1' && !alias.internal) {
                return alias.address;
            }
        }
    }
    return 'localhost';
}

const localIP = getLocalIP();
const localURL = `http://${localIP}:${PORT}`;

app.listen(PORT, () => {
    console.log(`\n=========================================`);
    console.log(`🚀 FileDrop Local is running!`);
    console.log(`📂 Sharing: ${SHARED_DIR}`);
    console.log(`🔑 Password: ${PASSWORD}`);
    console.log(`📱 Access from your phone at:`);
    console.log(`👉 ${localURL}`);
    console.log(`=========================================\n`);

    QRCode.toString(localURL, { type: 'terminal' }, function (err, url) {
        if (!err) console.log(url);
    });
});
