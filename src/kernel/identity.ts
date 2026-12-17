import { db } from "./storage";
import type { Skin, Writer } from "./models";

export const identity = {
  writers: () => db.getAll<Writer>("kernel_writers"),
  skins: () => db.getAll<Skin>("kernel_skins"),
  getWriter: (id: string) => db.get<Writer>("kernel_writers", id),
  getSkin: (id: string) => db.get<Skin>("kernel_skins", id),
};
