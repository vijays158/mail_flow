import multer from 'multer';
import { ApiError } from '../utils/ApiError.js';

// CSV upload: kept in memory (never written to disk), max 1 MB, one file, .csv only.
// Browsers report CSV files with different MIME types (Excel on Windows often sends
// application/vnd.ms-excel), so the file extension is checked as well.
const CSV_TYPES = ['text/csv', 'application/csv', 'text/plain', 'application/vnd.ms-excel', 'application/octet-stream'];

export const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024, files: 1 },
  fileFilter(req, file, cb) {
    const isCsv = /\.csv$/i.test(file.originalname) && CSV_TYPES.includes(file.mimetype);
    if (!isCsv) return cb(ApiError.badRequest('Please upload a .csv file'));
    cb(null, true);
  },
}).single('file');
