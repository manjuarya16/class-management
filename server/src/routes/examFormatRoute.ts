import { Router } from "express";
import validateZodBody from "@src/middleware/validateZodBody";
import { jwtAuth } from "@src/passport/passport";
import { requireAnyPermission, requirePermission } from "@src/middleware/requireTenantPermission";
import { examFormatInputSchema } from "@src/schemas/examFormatSchema";
import examFormatService from "@src/services/examFormatService";

const examFormatRouter = Router();
const examView = requireAnyPermission([["examinations", "can_view"], ["courses", "can_view"], ["dashboard", "can_view"]]);

examFormatRouter.get("/", jwtAuth, examView, examFormatService.list);
examFormatRouter.post(
  "/",
  jwtAuth,
  requirePermission("examinations", "can_add"),
  validateZodBody(examFormatInputSchema),
  examFormatService.create,
);
examFormatRouter.put(
  "/:id",
  jwtAuth,
  requirePermission("examinations", "can_edit"),
  validateZodBody(examFormatInputSchema),
  examFormatService.update,
);
examFormatRouter.delete("/:id", jwtAuth, requirePermission("examinations", "can_delete"), examFormatService.remove);

export default examFormatRouter;
