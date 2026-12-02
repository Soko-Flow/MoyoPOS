const MB = 1024 * 1024;

const IMAGES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const PURPOSES = {
  "product-image": { types: IMAGES, maxBytes: 5 * MB },
  "company-logo": { types: IMAGES, maxBytes: 2 * MB },
  "expense-receipt": {
    types: { ...IMAGES, "application/pdf": "pdf" },
    maxBytes: 10 * MB,
  },
};

module.exports = { MB, PURPOSES };
