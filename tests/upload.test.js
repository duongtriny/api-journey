import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { uploadFile, downloadFile, folderPath } from '../api/upload.js';
import { createMockReq, createMockRes } from './helpers/mock-http.js';

describe('api/upload.js (current behaviors)', () => {
  const uploadsDirExisted = fs.existsSync(folderPath);
  const createdFiles = [];

  beforeEach(() => {
    if (!fs.existsSync(folderPath)) {
      fs.mkdirSync(folderPath, { recursive: true });
    }
  });

  afterEach(() => {
    for (const file of createdFiles.splice(0)) {
      if (fs.existsSync(file)) {
        fs.unlinkSync(file);
      }
    }
    if (!uploadsDirExisted && fs.existsSync(folderPath)) {
      fs.rmSync(folderPath, { recursive: true, force: true });
    }
  });

  it('exports folderPath as "./uploads"', () => {
    assert.equal(folderPath, './uploads');
  });

  it('returns 400 when req.files is missing or empty', () => {
    for (const files of [undefined, {}]) {
      const req = createMockReq({ files });
      const res = createMockRes();

      uploadFile(req, res);

      assert.equal(res.statusCode, 400);
      assert.equal(res.body, 'No files were uploaded.');
    }
  });

  it('writes uploaded file bytes to ./uploads/<name> and sends success message', async () => {
    const filename = `test-upload-${Date.now()}.txt`;
    const expectedPath = path.join(folderPath, filename);
    createdFiles.push(expectedPath);

    const content = Buffer.from('hello api-journey');
    const req = createMockReq({
      files: {
        file: {
          name: filename,
          data: content,
        },
      },
    });
    const res = createMockRes();

    await new Promise((resolve) => {
      const origSend = res.send.bind(res);
      res.send = (payload) => {
        origSend(payload);
        resolve();
        return res;
      };
      uploadFile(req, res);
    });

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { message: 'Upload successful!' });
    assert.equal(fs.readFileSync(expectedPath, 'utf8'), 'hello api-journey');
  });

  it('downloadFile delegates to res.download with ./uploads/<filename>', () => {
    const req = createMockReq({ params: { filename: 'sample.txt' } });
    const res = createMockRes();

    downloadFile(req, res);

    assert.deepEqual(res.downloadArgs, { filePath: './uploads/sample.txt' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.sent, true);
  });

  it('downloadFile returns 500 when res.download invokes callback with error', () => {
    const req = createMockReq({ params: { filename: 'missing.txt' } });
    const res = createMockRes();
    res._downloadError = new Error('ENOENT');

    downloadFile(req, res);

    assert.equal(res.statusCode, 500);
    assert.equal(res.body, 'Error downloading file');
  });
});
