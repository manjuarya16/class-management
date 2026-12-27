import { Router } from "express";
import validateZodBody from "@src/middleware/validateZodBody";
import { jwtAuth } from "@src/passport/passport";
import { requireAnyPermission, requirePermission } from "@src/middleware/requireTenantPermission";
import { examConfigurationSchema } from "@src/schemas/examConfigurationSchema";
import examConfigurationService from "@src/services/examConfigurationService";

const examConfigurationRouter = Router();
const examView = requireAnyPermission([["examinations", "can_view"], ["courses", "can_view"], ["dashboard", "can_view"]]);

examConfigurationRouter.get("/list", jwtAuth, examView, examConfigurationService.list);
examConfigurationRouter.get("/", jwtAuth, examView, examConfigurationService.get);
examConfigurationRouter.delete("/:id", jwtAuth, requirePermission("examinations", "can_delete"), examConfigurationService.delete);
examConfigurationRouter.put(
  "/",
  jwtAuth,
  requireAnyPermission([["examinations", "can_add"], ["examinations", "can_edit"]]),
  validateZodBody(examConfigurationSchema),
  examConfigurationService.save,
);

export default examConfigurationRouter;
