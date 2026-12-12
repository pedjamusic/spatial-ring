import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { randomUUID } from 'crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, '../../uploads/assets');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// A photo's type comes from its first bytes, never from the client's filename or Content-Type
// (audit 4.3): uploads are served from the app's origin, so a client-chosen `.html` or `.js`
// would run as a page or script there. The saved extension comes from this table.
const WEBP_FORMAT_OFFSET = 8; // "WEBP" follows the 4-byte "RIFF" tag and a 4-byte size
const IMAGE_SIGNATURES = [
  { ext: 'jpg', parts: [{ offset: 0, magic: Buffer.from([0xff, 0xd8, 0xff]) }] },
  { ext: 'png', parts: [{ offset: 0, magic: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) }] },
  { ext: 'webp', parts: [{ offset: 0, magic: Buffer.from('RIFF') }, { offset: WEBP_FORMAT_OFFSET, magic: Buffer.from('WEBP') }] },
];

export const detectImageExtension = (buffer) =>
  IMAGE_SIGNATURES.find(({ parts }) =>
    parts.every(({ offset, magic }) => buffer.subarray(offset, offset + magic.length).equals(magic)),
  )?.ext;

// Runs after multer: the file is still in memory, so nothing reaches the served folder until its bytes pass.
const saveDetectedImage = async (req, res, next) => {
  if (!req.file) return next(); // the route answers "No photo file provided"
  const ext = detectImageExtension(req.file.buffer);
  if (!ext) return res.status(400).json({ error: 'Only JPEG/PNG/WebP images are allowed' });
  const filename = `${Date.now()}-${randomUUID()}.${ext}`;
  await fs.promises.writeFile(path.join(uploadsDir, filename), req.file.buffer);
  req.file.filename = filename;
  return next();
};

export const uploadAssetPhoto = [
  multer({
    storage: multer.memoryStorage(),
    limits: {
      // 2MB max file size (suitable for weak VM). docker/nginx.conf's client_max_body_size must stay above this.
      fileSize: 2 * 1024 * 1024,
    },
  }).single('photo'), // field name will be 'photo'
  saveDetectedImage,
];

// Helper to delete old photo file
export const deletePhotoFile = (filename) => {
  if (!filename) return;
  const filePath = path.join(uploadsDir, filename);
  if (fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
      console.log(`🗑️ Deleted old photo: ${filename}`);
    } catch (err) {
      console.error(`❌ Failed to delete photo ${filename}:`, err);
    }
  }
};
