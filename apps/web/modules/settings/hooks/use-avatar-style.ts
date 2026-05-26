"use client";

import { api } from "@workspace/backend/_generated/api";
import { useQuery } from "convex/react";

export const useAvatarStyle = () => {
  const appearanceSettings = useQuery(api.private.appearanceSettings.getOne);
  return appearanceSettings?.avatarStyle ?? "micah";
};
