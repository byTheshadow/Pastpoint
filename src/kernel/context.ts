import { eventJournal } from "./eventJournal";
import { createContext, useContext } from "react";
import { EventBus } from "./events";
import { db, type SandboxDB } from "./storage";

export type Kernel = {
  bus: EventBus;
  db: SandboxDB;
};

export const kernel: Kernel = {
  bus: new EventBus(eventJournal),
  db,
};

export const KernelContext = createContext<Kernel>(kernel);

export function useKernel() {
  return useContext(KernelContext);
}
