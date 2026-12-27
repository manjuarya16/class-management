import { Router } from "express";
import validateZodBody from "@src/middleware/validateZodBody";
import { jwtAuth } from "@src/passport/passport";
import { requireAnyPermission, requirePermission } from "@src/middleware/requireTenantPermission";
import { rankingSystemInputSchema } from "@src/schemas/rankingSystemSchema";
import rankingSystemService from "@src/services/rankingSystemService";

const rankingSystemRouter = Router();
const examView = requireAnyPermission([["examinations", "can_view"], ["courses", "can_view"], ["dashboard", "can_view"]]);

rankingSystemRouter.get("/", jwtAuth, examView, rankingSystemService.list);
rankingSystemRouter.post(
  "/",
  jwtAuth,
  requirePermission("examinations", "can_add"),
  validateZodBody(rankingSystemInputSchema),
  rankingSystemService.create,
);
rankingSystemRouter.put(
  "/:id",
  jwtAuth,
  requirePermission("examinations", "can_edit"),
  validateZodBody(rankingSystemInputSchema),
  rankingSystemService.update,
);
rankingSystemRouter.delete("/:id", jwtAuth, requirePermission("examinations", "can_delete"), rankingSystemService.remove);

export default rankingSystemRouter;
