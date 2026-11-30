import express from 'express';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const app = express();
const s3 = new S3Client({ region: process.env.AWS_REGION || 'us-east-1' });
const bucket = process.env.S3_BUCKET;
const publicBase = process.env.S3_PUBLIC_BASE;

app.use(express.json());

app.post('/api/editkit/presign', async (req, res) => {
  const { name, type, size } = req.body || {};
  if (typeof name !== 'string' || typeof type !== 'string' || typeof size !== 'number' || size <= 0 || size > 10 * 1024 * 1024) {
    res.status(400).json({ error: 'Invalid file metadata' });
    return;
  }
  if (!/^image\/(png|jpe?g|gif|webp|avif)$/.test(type) && type !== 'application/pdf') {
    res.status(400).json({ error: 'Unsupported file type' });
    return;
  }

  const key = `editkit/${crypto.randomUUID()}-${name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const command = new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: type, ContentLength: size });
  const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 300 });
  res.json({ uploadUrl, url: `${publicBase}/${key}`, name, size, mimeType: type });
});

app.listen(Number(process.env.PORT || 3000));
