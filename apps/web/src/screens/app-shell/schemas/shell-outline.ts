import { z } from "zod";
import { profileSchema } from "@/features/profiles/schemas/profiles";

export const shellOutlineSchema = profileSchema
  .pick({ kind: true, role: true, permissions: true, livemode: true })
  .extend({ transfers: z.boolean() });
