const storage = require("../../lib/storage");
const { ok, created } = require("../../utils/response");

exports.requestUpload = async (req, res) => {
  const { purpose, contentType } = req.valid.body;
  const upload = await storage.createUploadUrl({
    companyId: req.user.companyId,
    purpose,
    contentType,
  });
  created(res, upload);
};

exports.confirmUpload = async (req, res) => {
  const file = await storage.verifyUpload({
    companyId: req.user.companyId,
    key: req.valid.body.key,
  });
  ok(res, file);
};

exports.download = async (req, res) => {
  const { key, filename } = req.valid.query;
  const url = await storage.createDownloadUrl({
    companyId: req.user.companyId,
    key,
    filename,
  });
  ok(res, { url, expiresIn: 300 });
};
