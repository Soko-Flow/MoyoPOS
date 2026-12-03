const clientContext = (req) => ({
  ip: req.ip,
  userAgent: req.get("user-agent")?.slice(0, 512),
  sessionId: req.user?.sessionId,
  deviceId: req.user?.deviceId,
  deviceName: req.user?.deviceName,
});

module.exports = clientContext;
