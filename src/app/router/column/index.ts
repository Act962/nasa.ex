import { createColumn } from "./create";
import { updateNewOrder } from "./update-new-order";
import { updateColumn } from "./update";

// Apagar e listar colunas ficam no router do workspace
// (`workspace.deleteColumn`, `workspace.getColumnsByWorkspace`), já com
// escopo de empresa.
export const columnRoutes = {
  create: createColumn,
  update: updateColumn,
  updateNewOrder,
};
