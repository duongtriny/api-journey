/**
 * Minimal Express-compatible mock req/res helpers for characterization tests.
 */
export function createMockReq({
  body = {},
  params = {},
  query = {},
  headers = {},
  files = undefined,
} = {}) {
  return { body, params, query, headers, files };
}

export function createMockRes() {
  const res = {
    statusCode: 200,
    body: undefined,
    sent: false,
    downloadArgs: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      this.sent = true;
      return this;
    },
    send(payload) {
      this.body = payload;
      this.sent = true;
      return this;
    },
    download(filePath, cb) {
      this.downloadArgs = { filePath };
      if (this._downloadError) {
        cb(this._downloadError);
      } else {
        this.sent = true;
        cb(null);
      }
    },
  };
  return res;
}
