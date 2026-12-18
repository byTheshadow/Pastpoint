import { db } from "./storage";
import type { Skin, Writer } from "./models";
import { SEED_IDS } from "./seed";

export const identity = {
  writers: () => db.getAll<Writer>("kernel_writers"),
  skins: () => db.getAll<Skin>("kernel_skins"),
  getWriter: (id: string) => db.get<Writer>("kernel_writers", id),
  getSkin: (id: string) => db.get<Skin>("kernel_skins", id),
  /** 网名 / 签名写回真人 Writer。子应用不要直接 put kernel。 */
  async syncHumanCard(nick: string, signature: string) {
    const writer = await db.get<Writer>("kernel_writers", SEED_IDS.humanWriter);
    if (!writer) return;
    await db.put("kernel", "kernel_writers", {
      ...writer,
      cn: nick.trim() || writer.cn,
      bio: signature.trim(),
    });
  },
  putSkin: (skin: Skin) => db.put("kernel", "kernel_skins", skin),
};
