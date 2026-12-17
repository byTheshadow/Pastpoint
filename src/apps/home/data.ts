import { db } from "@kernel/storage";
import type { CircleEvent } from "@kernel/models";

export const homeData = {
  listEvents: () => db.getAll<CircleEvent>("home_circle_events"),
  putEvent: (event: CircleEvent) => db.put("home", "home_circle_events", event),
};
