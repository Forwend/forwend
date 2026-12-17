import type { z } from "zod";
import type { shellOutlineSchema } from "@/screens/app-shell/schemas/shell-outline";

/** What the shell remembers of the open profile: enough to draw its menu and page, nothing that names anyone. */
export type ShellOutline = z.infer<typeof shellOutlineSchema>;
