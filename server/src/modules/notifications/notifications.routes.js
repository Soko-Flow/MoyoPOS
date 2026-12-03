const { Router } = require("express");
const validate = require("../../middleware/validate");
const authenticate = require("../../middleware/authenticate");
const { userLimiter } = require("../../middleware/security");
const schema = require("./notifications.schema");
const controller = require("./notifications.controller");
const marketingSchema = require("../marketing/marketing.schema");
const marketing = require("../marketing/marketing.controller");

const router = Router();

router.use(authenticate, userLimiter);

router.get("/", validate(schema.list), controller.list);
router.get("/unread-count", controller.unreadCount);
router.get("/stream", validate(schema.stream), controller.stream);
router.get("/preferences", controller.getPreferences);
router.put(
  "/preferences",
  validate(schema.setPreferences),
  controller.setPreferences,
);
router.post("/read-all", controller.readAll);
router.post("/:id/read", validate(schema.idParams), controller.read);
router.delete("/:id", validate(schema.idParams), controller.remove);
router.get("/marketing", marketing.getConsent);
router.put(
  "/marketing",
  validate(marketingSchema.setConsent),
  marketing.setConsent,
);

module.exports = router;
