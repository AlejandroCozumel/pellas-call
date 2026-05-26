import { atom } from "jotai";
import { Doc } from "@workspace/backend/_generated/dataModel";

export const statusFilterAtom = atom<
  Doc<"conversations">["status"] | "all"
>("all");
