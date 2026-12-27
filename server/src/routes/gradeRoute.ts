import { Router } from "express";
import validateZodBody from "@src/middleware/validateZodBody";
import { jwtAuth } from "@src/passport/passport";
import { requireAnyPermission, requirePermission } from "@src/middleware/requireTenantPermission";
import { gradeInputSchema } from "@src/schemas/gradeSchema";
import gradeService from "@src/services/gradeService";

const gradeRouter = Router();
const examView = requireAnyPermission([["examinations", "can_view"], ["courses", "can_view"], ["dashboard", "can_view"]]);

gradeRouter.get("/", jwtAuth, examView, gradeService.list);
gradeRouter.post("/standard", jwtAuth, requireAnyPermission([["examinations", "can_add"], ["examinations", "can_edit"]]), gradeService.applyStandardScale);
gradeRouter.post("/", jwtAuth, requirePermission("examinations", "can_add"), validateZodBody(gradeInputSchema), gradeService.create);
gradeRouter.put("/:id", jwtAuth, requirePermission("examinations", "can_edit"), validateZodBody(gradeInputSchema), gradeService.update);
gradeRouter.delete("/:id", jwtAuth, requirePermission("examinations", "can_delete"), gradeService.remove);

export default gradeRouter;
